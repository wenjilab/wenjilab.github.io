// Included by cms_browser.cjs after exercising shared drafts and rollback.
// A synthetic local handler and temp SQLite DB service every request.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {makeHarness,readScripts}=require('./smoke.cjs');

module.exports=async function checkGroups({page,one,admin,show,login,logout,owner,readDrafts,catalog,ui}){
 const groupTab=async()=>{await admin('tab','groups');await show('#wgRows [data-wg-case]')};
 const save=async()=>{await one('#wgSave').click();await show('#waNotice.wa-ok')};
 await groupTab();
 const first='asthma',second='acute-chest-pain',original=await readDrafts(owner);
 for(const id of [first,second])await one('[data-wg-case="'+id+'"]').check();
 await one('#wgDestination').selectOption('new');
 await one('#wgNewCat').fill('护生问诊');
 await one('#wgNewSection').fill('初学者');
 await save();
 assert.equal(await page.locator('#waDrafts [data-draft]:checked').count(),2);
 await logout(owner);
 const editor=await login('10001');
 await groupTab();
 await one('#wgCat').selectOption('护生问诊');
 await one('#wgSection').selectOption('初学者');
 assert.equal(await page.locator('#wgRows article').count(),2);
 await page.setViewportSize({width:390,height:844});
 assert(await one('#wjAdmin').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
 await one('[data-wg-mode="rename"]').click();
 await one('#wgRename').fill('入门练习');
 await one('#wgQuery').fill('asthma');
 assert.equal(await page.locator('#wgRows article').count(),1);
 assert.match(await one('#wgSummary').innerText(),/整组 2 份/);
 await save();
 await page.setViewportSize({width:1366,height:890});
 await groupTab();
 await one('#wgCat').selectOption('护生问诊');
 await one('[data-wg-mode="rename"]').click();
 await one('#wgRename').fill('通用实训');
 await save();
 const saved=await readDrafts(editor,'10001');
 for(const id of [first,second]){
  const old=original.find(r=>r.item.id===id),row=saved.find(r=>r.item.id===id);
  assert.deepEqual(row.item.catalogGroup,{category:'通用实训',section:'入门练习'});
  assert.equal(row.item.dept,old.item.dept);
  assert.deepEqual(row.item.config,old.item.config);
  assert.equal(row.uid,'10001');
 }
 const [download]=await Promise.all([page.waitForEvent('download'),admin('issueBatch')]);
 const signed=JSON.parse(fs.readFileSync(await download.path(),'utf8'));
 assert.equal(signed.length,2);
 assert(signed.every(r=>r.publisher==='10001'));
 await show('#waNotice.wa-ok');
 await admin('openDraft');await ui('confirmInformation');await show('#questions');
 await ui('files');await ui('manageSave');await show('#releaseGroup');
 assert.match(await one('#releaseGroup option:checked').innerText(),/通用实训 \/ 入门练习/);
 await ui('close');await ui('files');await ui('manageDashboard');
 await show('#wdReport .wd-stat');await admin('tab','cases');
 await admin('chartPaste');await show('#chartRaw');
 assert(await one('#chartAI').isChecked());
 await ui('close');await page.goto('https://wenjilab.com/admin');await show('#wdReport .wd-stat');
 await logout(editor);

 // Install the two signed changes as the next directory in a clean, offline
 // public app. Preserve the in-progress case and its previous definition.
 const {run,ctx}=makeHarness();
 run(readScripts(path.join(__dirname,'../offline.html')));
 const entries=new Map(catalog.cases.map(d=>[d.id,d]));
 for(const r of signed)entries.set(r.id,r);
 ctx.next={...catalog,revision:'1111222233334444',cases:[...entries.values()]};
 run("const frozen=JSON.stringify(p());installDirectory(next,new Map());goto('cases');assert.equal(JSON.stringify(p()),frozen)");
 assert.match(run('casesPage()'),/>通用实训</);
 run("typeCat='通用实训';deptFilter='入门练习'");
 assert.deepEqual(Array.from(run("visibleCases().map(d=>d.id)")).sort(),[first,second].sort());
 run("typeCat='全部';deptFilter='';caseQuery='入门练习'");
 assert.deepEqual(Array.from(run("visibleCases().map(d=>d.id)")).sort(),[first,second].sort());
 run("caseQuery='';typeCat='内科'");
 assert.equal(run("visibleCases().some(d=>d.id==='asthma')"),false);
 run("typeCat='全部';deptFilter='';caseQuery='';bookmarks.add('asthma');typeCat='已收藏'");
 assert.deepEqual(Array.from(run('departmentsInCategory()')),['入门练习']);
 console.log('Groups passed: both accounts, mobile, mixed-department move, two levels of rename, filtering, attribution, unchanged checklists and local state.');
};
