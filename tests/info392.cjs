// Run against a built offline snapshot. Only synthetic teaching cases are used here.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();run(readScripts());
const {S,startPlan,fullPlan,decodePlan,infoSelect,infoRows,givenFields,updateHistory,currentHx,
 candidateSummary,parseVitals,oxygenString,hxString,seedProfile}=run(
 '({S,startPlan,fullPlan,decodePlan,infoSelect,infoRows,givenFields,updateHistory,currentHx,candidateSummary,parseVitals,oxygenString,hxString,seedProfile})');
const plan=id=>startPlan(S.templates.get(id));
const reopen=w=>decodePlan(JSON.parse(JSON.stringify(fullPlan(w)))).p;
const item=(q,code)=>infoRows(q).find(c=>c.code===code);
let cases=0,registered=0;
for(const d of S.templates.values()){
 if(!d.profile)continue;
 const q=startPlan(d).p,given=givenFields(q);
 for(const c of infoRows(q)){
  if(!c.value||d.config?.entries?.[c.id]?.exam===false)continue;
  assert(c.exam&&given[c.code]===c.value,d.id+' missing default registration '+c.code);
  registered++
 }
 const h=currentHx(q);
 if(!h?.vitals)continue;
 const edited=parseVitals(['37.1','88','21','118/72','96','模拟测量条件']);
 updateHistory(q,{vitals:edited});
 const after=currentHx(q),role=S.patient(q);
 assert(!after.detached&&after.onset===h.onset&&after.exam===h.exam,d.id+' lost history after vitals edit');
 assert(role.includes(hxString(edited))&&role.includes(oxygenString(edited)),d.id+' stale observations');
 assert(!candidateSummary(q).includes('模拟测量条件'),d.id+' student summary leaked examination');
 cases++
}
const w=plan('copd'),q=w.p;
const level=q.teaching.level;
const name=item(q,'A01.01'),bed=item(q,'A02.03');
infoSelect(q,name,'ask');infoSelect(q,bed,'closed');
assert(!candidateSummary(q).includes(name.value)&&!candidateSummary(q).includes(bed.value));
assert(S.patient(q).includes(name.value)&&!S.patient(q).includes(bed.value));
infoSelect(q,bed,'ask');
assert.equal(S.state(q,bed.id).source,'document');
assert(!S.patient(q).split('六、体格检查与客观资料')[0].includes(bed.value));
assert(S.patient(q).split('六、体格检查与客观资料')[1].includes(bed.value));
const old=JSON.stringify(currentHx(q)),x=[37.5,84,19,'117/68',97,'鼻导管吸氧 1 L/min'];
updateHistory(q,{vitals:x,onset:'模拟起病经过。',exam:'肺部听诊｜双肺呼吸音清。'});
assert.equal(S.state(q,'rr').value,'呼吸19次/分');
assert.match(S.state(q,'spo').value,/97%.*1 L\/min/);
assert.match(S.state(q,'lung').value,/双肺呼吸音清/);
assert(!S.patient(q).includes('散在哮鸣音'));
assert.match(S.state(q,'orders').value,/2 L\/min/,'a reading must not change orders');
assert.equal(q.teaching.level,level,'changing general information changed exam difficulty');
assert.notEqual(JSON.stringify(currentHx(q)),old);
assert.equal(S.patient(reopen(w)),S.patient(q));
assert.deepEqual(givenFields(reopen(w)),givenFields(q));
// The same linked observation can be closed or rewritten on the next page.
// Do not resurrect its old value from step 2 or mutate the saved original.
const historyStamp=JSON.stringify(q.hxEdit);
S.setOpen(q,'rr',false);
assert(!S.patient(q).includes('R 19 次/分')&&S.patient(q).includes('BP 117/68'));
assert(!run('authoredText')(q).includes('R 19 次/分'));
assert.equal(currentHx(q,null,true).vitals[2],19);
S.setOpen(q,'rr',true);
assert(S.patient(q).includes('R 19 次/分'));
S.setOpen(q,'spo',false);
assert(!S.patient(q).includes('97%')&&!S.patient(q).includes('「，静息状态'));
S.setOpen(q,'spo',true);
assert(S.patient(q).includes('97%'));
S.setOpen(q,'lung',false);
assert(!S.patient(q).includes('双肺呼吸音清')&&!run('authoredText')(q).includes('双肺呼吸音清'));
S.setOpen(q,'lung',true);
assert(S.patient(q).includes('双肺呼吸音清'));
S.setExam(q,'rr',true);
S.write(q,'rr',{value:'呼吸32次/分',note:''});
for(const output of [S.patient(q),run('authoredText')(q)]){
 assert(output.includes('呼吸32次/分')&&!output.includes('R 19 次/分')&&output.includes('117/68'))
}
assert.equal(JSON.stringify(q.hxEdit),historyStamp);
const standard=plan('copd').p;
assert.equal(currentHx(standard).vitals[2],22,'original catalog mutated');
delete standard.registration;
assert.equal(Object.keys(givenFields(standard)).length,8,'legacy profile disclosure changed');
assert.equal(Object.keys(givenFields(S.validateImport(standard))).length,8);
seedProfile(standard);
assert.equal(Object.keys(givenFields(standard)).length,8,'re-roll changed existing disclosure');
for(const [id,index,want] of [['preeclampsia','P02.02',/148\/94.*117\/68/],['recurrent-falls','P02.02',/117\/68.*118\/68/],['sepsis-adult','P02.02',/26次.*94\/60.*19次.*117\/68/]]){
 const q=plan(id).p;
 updateHistory(q,{vitals:x});assert.match(S.state(q,index).value,want,'changed historical measurements')
}
const empty=S.create('custom');
empty.importedChart=true;
updateHistory(empty,{vitals:parseVitals(['37.2','','','','',''])});
const partial=S.patient(S.validateImport(empty));
assert(partial.includes('T 37.2 ℃'));
assert(!/NaN|null|P 0 |BP 0|SpO₂ 0%|WJ-/.test(partial));
assert.throws(()=>S.validateImport({...q,registration:['X00.00']}));
for(const [index,bad] of [[0,'37.52'],[1,'1.5'],[2,'-1'],[3,'117/'],[3,'90/118'],[4,'101'],[5,'x\nx']]){
 const v=x.slice();v[index]=bad;
 assert.throws(()=>S.validateImport({...q,hxEdit:{vitals:v}}))
}
console.log('Verified general information, vital signs and student visibility for '+cases+' cases and '+registered+' nonempty profile fields.');
