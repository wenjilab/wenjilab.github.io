// Exercise the release UI without calling external services or storing credentials.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {makeHarness,readScripts}=require('./smoke.cjs');
const source=readScripts(path.resolve(__dirname,'../offline.html'));
const link='class="maintenance-link"';
const manage=source.replace('const getPublished=null;',"const getPublished=async()=>null,siteRoot='/',welcomeIntro={ready(){}};");
function boot(hostname){
 const ctx=makeHarness();
 if(hostname)ctx.window.location=ctx.ctx.location=new URL('https://'+hostname+'/');
 ctx.run(hostname?manage:source);
 return ctx
}
async function runTest(){
 for(const hostname of ['','home.wenjilab.com','wenjilab.com']){
  const {run,get,click}=boot(hostname);
  const home=get('app').innerHTML;
  assert(!home.includes(link));
  assert.match(home,/用户登录/);
  assert(!home.includes('class="welcome-step"')&&!home.includes('data-a="continueRecent"'));
  if(hostname==='wenjilab.com')assert(home.includes('data-a="userAccess"'));
  else assert(home.includes('https://wenjilab.com/?signin=1'));
  await click('files');
  assert.doesNotMatch(get('pop').innerHTML,/data-a="adminPanel"|管理员维护/);
  await click('close');await click('nav','cases');
  assert(!get('app').innerHTML.includes(link));
  assert.equal(get('app').innerHTML.match(/class="publisher-credit"/g)?.length,run('published.cases.length'));
  run(`for(const d of published.cases){
    assert.equal(publisherName(d),d.publisher==='10001'?'HF':'管理员');
    assert.equal(publisherName(copyObj(d)),publisherName(d));
    assert.equal(publisherName({...d,dx:'仅在本机修改的病例名称'}),'未发布')
   }`);
  await click('area','evaluate');
  assert(!get('app').innerHTML.includes(link));
  await click('area','build');
  assert(!get('app').innerHTML.includes(link));assert.match(get('app').innerHTML,/用户登录/)
 }
 const {run,get,click}=boot('wenjilab.com');
 run(`const origin=def(),oldName=publisherName(origin),forged={...copyObj(origin),version:nextCaseVersion(origin),publisher:'10001',receipt:'a'.repeat(64)};
 assert.throws(()=>validateCase({...forged,publisher:'<b>修改</b>'}));
 assert.throws(()=>validateCase({...forged,publisher:10001}));
 assert.throws(()=>validateCase({...forged,publisher:undefined}));
 assert.throws(()=>validateCase({...forged,receipt:'0'.repeat(63)}));
 validateCase(forged);
 assert.equal(publisherName(forged),'未发布');
 assert.equal(publisherName(null),'未发布');
 assert.equal(publisherName(S.definition(S.create('custom'))),'未发布');
 installDirectory(published,new Map([[forged.id,forged]]));
 assert.equal(publisherName(S.templates.get(forged.id)),'未发布');
 const batch={...published,revision:'a'.repeat(16),cases:published.cases.map(d=>d.id===forged.id?copyObj(forged):d)};
 installDirectory(batch,new Map());
 assert.equal(publisherName(S.templates.get(forged.id)),'HF');
 assert.equal(publisherName(copyObj(origin)),oldName);
 assert.equal(publisherName({...forged,publisher:'10000'}),'未发布');
 const t=S.templates.get(forged.id);
 setup(t.id)`);
 assert.match(get('pop').innerHTML,/发布者 HF/);
 run("spaces.set('publisher-test',startPlan(t));caseChange('publisher-test')");
 await click('confirmInformation');
 for(const mode of ['form','record','docs']){
  await click('phase',mode);
  assert.match(get('app').innerHTML,/发布者 HF/);
  assert(!get('app').innerHTML.includes(link))
 }
 for(const action of ['settings','preview','newCaseFile']){
  await click(action);
  assert.match(get('pop').innerHTML,/发布者 HF/);
  assert.doesNotMatch(get('pop').innerHTML,/data-a="(?:downloadSigned|cloudSaveCase)"/);
  await click('close')
 }
 run(`let uid='10000',cloud=null,signed=0,downloaded=null,cloudItem=null,wrong=false;
 Object.assign(adminUI,{
 identity:()=>({active:true,uid,name:publisherLabels[uid]}),
 issueCase:async item=>{
  assert(!('publisher' in item||'receipt' in item));signed++;
  return {...item,publisher:wrong?'10001':uid,receipt:'b'.repeat(64)}
 },
 saveDraft:async item=>{cloud=item},currentDraft:()=>cloudItem});
 download=(n,t)=>{downloaded=JSON.parse(t)};
 newRecord('DO_NOT_EXPORT',rawCases.A,true);
 const openExport=()=>{
  caseExportDialog(true);
  for(const [key,val] of Object.entries({Mode:'revise',Dept:t.dept,Dx:t.dx,Chief:p().chief,Change:'回归测试'}))$('release'+key).value=val;
  $('releaseConfirm').checked=true
 };
 openExport()`);
 assert.match(get('pop').innerHTML,/本次署名　管理员/);
 assert.match(get('pop').innerHTML,/保存云端草稿/);
 assert.match(get('pop').innerHTML,/下载署名版/);
 await run("downloadCase()");
 run(`assert(!('publisher' in downloaded||'receipt' in downloaded));
 assert.equal(signed,0);assert.equal(cloud,null);
 downloaded=null;openExport();wrong=true`);
 await run("downloadCase('signed')");
 assert.match(get('releaseError').textContent,/署名不一致/);
 run("assert.equal(downloaded,null);wrong=false;openExport()");
 await run("downloadCase('signed')");
 run(`assert.equal(signed,2);assert.equal(downloaded.publisher,'10000');
 assert.equal(publisherName(downloaded),'未发布');
 assert(!JSON.stringify(downloaded).includes('DO_NOT_EXPORT'));openExport();uid='10001'`);
 await run("downloadCase('draft')");
 assert.match(get('releaseError').textContent,/登录已变更/);
 run("assert.equal(cloud,null);openExport()");
 await run("downloadCase('draft')");
 run(`assert(!('publisher' in cloud||'receipt' in cloud));
 assert(!JSON.stringify(cloud).includes('DO_NOT_EXPORT'));
 assert.equal(cloud.id,t.id);
 assert.equal(cloud.version,nextCaseVersion(t));
 cloudItem=cloud;spaces.set('continue-cloudItem',startPlan(cloudItem));caseChange('continue-cloudItem');openExport();
 assert.equal($('releaseId').value,cloudItem.id);
 assert.equal($('releaseVersion').value,cloudItem.version);
 assert($('releaseId').readOnly);`);
 await run("downloadCase('draft')");
 run(`assert.equal(cloud.id,cloudItem.id);assert.equal(cloud.version,cloudItem.version);
 assert.equal(cloud.chiefs.length,cloudItem.chiefs.length);
 cloudItem={...cloud,id:'test-new-cloud-item',version:'1.0.0',sort:10000};
 spaces.set('new-cloud',startPlan(cloudItem));caseChange('new-cloud');openExport()`);
 await run("downloadCase('draft')");
 run("assert.equal(cloud.id,cloudItem.id);assert.equal(cloud.version,'1.0.0');assert.equal(cloud.sort,10000)");
 console.log('Case publisher checks passed: homepage-only link, published bylines, local preview isolation, archived versions, explicit signature, account mismatch, cloud draft round trips.')
}
runTest().catch(e=>{console.error(String(e.stack).slice(-1200));process.exitCode=1})
