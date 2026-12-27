// Exercise the released master presets against a fixed reference bank, independent of catalog changes.
'use strict';
const path=require('node:path');
const assert=require('node:assert/strict');
const project=path.resolve(__dirname,'..');
const {makeHarness,readScripts}=require(path.join(project,'tests/smoke.cjs'));
const {run}=makeHarness();
const file=path.resolve(process.argv[2]||path.join(project,'offline.html'));
let src=readScripts(file);
assert(src.includes('return {mount,dirty,reset}'),'checklist presets not found');
// Expose the actual private preset builder in this throwaway VM only.
src=src.replace('return {mount,dirty,reset}','return {mount,dirty,reset,preset,examples}');
run(src);
const {S,startPlan,fullPlan,decodePlan,makeTeachingCase,nextCaseVersion,initSession,withChecklist,WenjiLists,validateCase,
 analyze,assessmentRows,profileFields,makeWork}=run(`({S,startPlan,fullPlan,decodePlan,makeTeachingCase,nextCaseVersion,initSession,withChecklist,WenjiLists,validateCase,analyze,assessmentRows,profileFields,makeWork})`);
const clone=v=>JSON.parse(JSON.stringify(v));
const cases=['revisions','medicine','surgery','family-care','specialties'].flatMap(name=>require('../cases/'+name+'-20261226.bundle.json'));
for(const d of cases)S.templates.set(d.id,d);
const lists=WenjiLists.examples.map((_,i)=>WenjiLists.preset(i));
assert.equal(cases.length,172);assert.equal(lists.length,4);
const beforeAll=JSON.stringify(cases),beforeLists=JSON.stringify(lists);
let transcript;
require(path.join(project,'tests/copd.cjs'))(code=>{
 const x=run(code);
 if(x.analyze)x.analyze=(p,s,...args)=>{
  const result=analyze(p,s,...args);
  if(!transcript&&result.turns.length===42&&result.rows.filter(r=>r.status==='ok').length===26)transcript=clone(s);
  return result
 };
 return x
});
assert(transcript);
const oldResult=analyze(startPlan(S.templates.get('copd')).p,transcript);
const oldProof=Object.fromEntries(assessmentRows(oldResult).map(r=>[r.id,r.value]));
const required=oldResult.rows.filter(r=>r.status==='ok');assert.equal(required.length,26);
const errors=new Map();
let merges=0,roundtrips=0,family=0,unchanged=0,combined=0,facets=0,copd=0;
function err(id,list,e){
 const msg=String(e.message).split('\n')[0].slice(0,240);
 if(!errors.has(msg))errors.set(msg,{n:0,first:id+' '+list,trace:e.stack.split('\n').find(s=>s.includes('checklist_merge.cjs:'))});
 errors.get(msg).n++;
}
function activeTargets(w,code){
 const items=S.bank(w.p).items;
 const ids=code==='H03.05'&&w.p.kind==='copd'?['limit']:items.filter(x=>x.code===code).map(x=>x.id);
 assert(ids.length,'missing code '+code);
 return ids.map(id=>S.state(w.p,id)).filter(c=>c.exam);
}
function checkCopd(w){
 const result=analyze(w.p,transcript,w.custom);
 const proof=Object.fromEntries(assessmentRows(result).map(r=>[r.id,r.value]));
 for(const r of required){
  const actual=result.rows.find(a=>a.id===r.id);
  assert(actual&&actual.status==='ok','COPD lost scoring for '+r.id+' ('+actual?.status+')');
  assert.deepEqual([...actual.evidence],[...r.evidence],'COPD evidence '+r.id);
  assert.equal(actual.value,r.value,'COPD answer '+r.id);
  assert.equal(proof[r.id],oldProof[r.id],'COPD paper '+r.id);
 }
 copd++;
}
function verify(w,attached,d){
 assert.equal(w.sessions.length,0,'copied a transcript');
 assert.deepEqual(clone(w.p.lists),clone(attached),'attached list mismatch');
 assert.equal(S.speaker(w.p),d.reporter||'patient','speaker changed');
 for(const l of attached)for(const r of l.items){
  const active=activeTargets(w,r.code);
  assert(active.length,'inactive '+r.code);
  for(const c of active){
   assert(c.mode!=='closed','closed '+r.code);
   if(d.reporter==='family')assert.equal(c.source,'family','speaker for '+r.code);
   if(d.id==='copd'&&c.id!==r.code)facets++;
  }
 }
 if(d.id==='copd')checkCopd(w);
}
function exportImport(w,attached,d){
 const before=JSON.stringify(w);
 const file=clone(makeTeachingCase(w.p,w.custom,{mode:'revise',id:d.id,version:nextCaseVersion(d),dx:d.dx,dept:d.dept,chief:w.p.chief,change:'仅本机回归测试'}));
 assert(!JSON.stringify(file).includes('DO_NOT_COPY'),'private session leaked');
 assert.equal(file.id,d.id);
 assert.deepEqual(clone(file.config.lists),clone(attached));
 const revised=startPlan(validateCase(file));
 verify(revised,attached,d);
 const reopened=decodePlan(clone(fullPlan(revised)));
 verify(reopened,attached,d);
 assert.equal(JSON.stringify(w),before,'export mutated merged workspace');
 roundtrips++;
}
function check(d){
 const orig=startPlan(d);
 orig.sessions.push(initSession('u-merge-test','DO_NOT_COPY','护生：还有什么想说的吗？\n患者：没有。'));
 orig.sid=orig.sessions[0].id;
 const before=JSON.stringify(orig);
 for(const l of lists){
  try{
   const w=withChecklist(orig,l);
   assert.notEqual(w.p.id,orig.p.id,'new workspace reused id');
   verify(w,[l],d);merges++;
   if(d.reporter==='family')family++;
   exportImport(w,[l],d);
   assert.equal(JSON.stringify(orig),before,'source workspace changed');
   unchanged++;
  }catch(e){err(d.id,l.name,e)}
 }
 try{
  let w=orig;
  for(const l of lists)w=withChecklist(w,l);
  verify(w,lists,d);exportImport(w,lists,d);combined++;
  assert.equal(JSON.stringify(orig),before,'combined source changed');
 }catch(e){err(d.id,'all',e)}
 assert.equal(JSON.stringify(orig),before,'source changed for '+d.id);
}
const targeted=cases.find(c=>c.id==='copd');
try{
 const orig=startPlan(targeted),single=clone(lists[1]);
 single.items=single.items.filter(r=>r.code==='H03.05');
 assert.equal(single.items.length,1);
 S.setExam(orig.p,'limit',false);assert.equal(S.state(orig.p,'limit').exam,false);
 const w=withChecklist(orig,single);
 assert.equal(S.state(w.p,'limit').exam,true,'isolated H03.05 did not select limit');
 assert.equal(S.state(orig.p,'limit').exam,false,'isolated H03.05 mutated source');
 checkCopd(w);
 console.log('H03.05 → limit verified in isolation.');
}catch(e){err(targeted.id,'H03.05 only',e)}
for(const d of [...cases].sort((a,b)=>Number(b.id==='copd')-Number(a.id==='copd')||Number(b.reporter==='family')-Number(a.reporter==='family')))check(d);
assert.equal(JSON.stringify(cases),beforeAll,'source catalog changed');
assert.equal(JSON.stringify(lists),beforeLists,'source presets changed');
console.log({merges,combined,roundtrips,family,unchanged,facets,copd});
if(errors.size){console.log([...errors.entries()].slice(0,14));process.exitCode=1}
else {assert.equal(merges,688);assert.equal(combined,172);assert.equal(roundtrips,860);assert.equal(family,32);assert.equal(unchanged,688);console.log('All merge checks passed.')}
