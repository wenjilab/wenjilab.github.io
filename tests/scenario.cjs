'use strict';
const {makeHarness,readScripts}=require('./smoke.cjs');
const assert=require('node:assert/strict');
const {run}=makeHarness();
run(readScripts());
const {S,startPlan,decodePlan,fullPlan,makeTeachingCase,validateCase}=run('({S,startPlan,decodePlan,fullPlan,makeTeachingCase,validateCase})');
let checked=0,counts={};
const cases=[...S.templates.values()];
for(const d of cases){
 for(const chief of d.chiefs){
  const w=startPlan(d,chief),q=w.p;
  const root=S.active(q),frozen=JSON.stringify(root.map(c=>[c.id,c.source,c.value,c.exam]));
  const guard=c=>c.source!==S.speaker(q)||c.code.startsWith('A')||!S.ready(c);
  const saved=JSON.stringify(root.filter(guard));
  const priority={opening:0,broad:1,direct:2,follow:3},previous={};
  for(const level of ['basic','standard','advanced']){
   S.setDifficulty(q,level);
   const rows=S.active(q),oral=S.disclosureItems(q);
   assert.equal(JSON.stringify(rows.map(c=>[c.id,c.source,c.value,c.exam])),frozen,d.id);
   assert.equal(JSON.stringify(rows.filter(guard)),saved,d.id);
   for(const c of oral){
    assert(priority[c.mode]>=(previous[c.id]??0),d.id+' '+c.id);
    previous[c.id]=priority[c.mode];
   }
   if(level==='advanced')assert.equal(S.opening(q),'您好，我准备好了。');
   const n=rows.filter(c=>c.mode==='opening').length;
   counts[level+'-'+n]=(counts[level+'-'+n]||0)+1;
   for(const mode of ['practice','exam']){
    q.teaching.mode=mode;
    const prompt=S.patient(q);
    assert(prompt.includes(S.difficulty[level])&&prompt.includes(S.lessons[mode]));
    assert.equal(prompt.includes('第一次只问好'),mode==='practice');
    assert.equal(prompt.includes('考试全程不引导'),mode==='exam');
    if(mode==='exam')assert(!prompt.includes('允许引导时可用线索'));
    assert(!rows.filter(c=>c.source==='document').some(c=>prompt.includes(S.keyText(c)+'｜')));
    assert(prompt.includes('「'+S.opening(q)+'」'));
    checked++;
   }
  }
 }
}
const q=startPlan(S.templates.get('copd')).p;
S.setDifficulty(q,'standard');q.teaching.mode='practice';
assert.equal(S.state(q,'amount').mode,'follow');
const prompt=S.patient(q);
assert(!S.opening(q).includes('黄'));
assert(prompt.includes('仅供具体追问时核对的完整主诉')&&prompt.includes('变黄'));
const proxy=S.create('custom');proxy.importedChart=true;
S.write(proxy,'B01.01',{mode:'family',exam:true,source:'family',value:'孩子有点喘。'});
S.setDifficulty(proxy,'standard');
assert.equal(S.opening(proxy),'孩子有点喘。');
assert(S.patient(proxy).includes('家属'));
const w=decodePlan(JSON.parse(JSON.stringify(fullPlan({p:q,sessions:[],custom:{}}))));
assert.equal(S.patient(w.p),prompt);
const file=makeTeachingCase(q,{}, {mode:'revise',id:'copd',version:'1.2.0',dept:q.department,dx:S.definition(q).dx,chief:q.chief});
assert.equal(file.config.teaching.mode,'practice');
const reload=S.createFromTemplate(file.id,file.chiefs[0],file);
assert.equal(reload.teaching.level,'standard');
assert(S.patient(reload).includes('问诊练习'));
assert.throws(()=>validateCase({...file,config:{...file.config,teaching:{mode:'tutor',level:'standard'}}}));
assert.throws(()=>S.validateImport({...q,teaching:{mode:'exam',level:'advanced',other:'bad'}}));
S.write(q,'amount',{mode:'direct'});
assert.equal(q.teaching.level,'custom');
const imported=S.create('custom');
imported.importedChart=true;
S.write(imported,'B01.01',{value:'脱敏模拟病史。'.repeat(30),source:'patient',mode:'direct',exam:true});
S.write(imported,'F02.01',{value:'已关闭',mode:'closed',exam:true});
S.setDifficulty(imported,'basic');
assert.equal(S.opening(imported),'您好，我准备好了。');
assert(!S.patient(imported).includes('已关闭'));
console.log('Scenario checks passed',cases.length,'cases',checked,'prompts',counts)
