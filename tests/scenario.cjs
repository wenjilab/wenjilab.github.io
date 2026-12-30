'use strict';
const {makeHarness,readScripts}=require('./smoke.cjs');
const assert=require('node:assert/strict');
const {run}=makeHarness();
run(readScripts());
const {S,startPlan,decodePlan,fullPlan,makeTeachingCase,validateCase,candidateSummary,teachingOpening}=
 run('({S,startPlan,decodePlan,fullPlan,makeTeachingCase,validateCase,candidateSummary,teachingOpening})');
const cases=Array.from(S.templates.values()),levels=['basic','standard','advanced'];
assert.deepEqual(levels.map(k=>S.difficulty[k]),['容易','中等','较难']);
assert.equal(S.lessons.exam,'考试模式');assert.equal(S.lessons.practice,'练习模式');
const rank={opening:0,broad:1,direct:2,follow:3};
const facts=rows=>JSON.stringify(rows.map(c=>[c.id,c.source,c.value,c.exam]));
const clean=s=>s.trim().replace(/[。！？!?…]$/,'');
const label=(d,i)=>d.id+' / 主诉 '+(i+1);
const readPlan=q=>decodePlan(JSON.parse(JSON.stringify(fullPlan({p:q,sessions:[],custom:{}})))).p;
let pairs=0,examChecks=0,practiceChecks=0,stabilityChecks=0,totalHints=0,invalidationChecks=0;
const hintCases=new Set(),counts={};
for(const d of cases){
 for(const [i,chief] of d.chiefs.entries()){
  const q=startPlan(d,chief).p,tag=label(d,i),role=S.speaker(q),chiefId=S.chiefId(q);
  const original=S.active(q),snapshot=facts(original);
  const guard=c=>c.source!==role||c.code.startsWith('A')||!S.ready(c);
  const fixed=JSON.stringify(original.filter(guard));
  const safe=()=>{
   const rows=S.active(q);
   assert.equal(facts(rows),snapshot,tag+' altered facts, speakers or chosen items');
   assert.equal(JSON.stringify(rows.filter(guard)),fixed,tag+' changed registration, independent or closed items');
   return rows
  };
  pairs++;
  assert.equal(q.teaching.mode,'exam',tag);
  assert.equal(q.teaching.level,'standard',tag);
  const full=teachingOpening(d,chief),initial=S.opening(q);
  assert.equal(clean(S.state(q,chiefId).value),clean(full),tag+' truncated stored complaint');
  assert.equal(clean(initial),clean(S.firstLine(q,S.state(q,chiefId))),tag+' default opening');
  assert(clean(initial)&&clean(full).startsWith(clean(initial)),tag+' invented opening');

  // One practice scenario per chief complaint. Subsequent replays check that
  // changing the remembered exam level cannot change its instructions.
  const oldEntries=JSON.stringify(q.entries);
  S.setLesson(q,'practice');
  assert.equal(JSON.stringify(q.entries),oldEntries,tag+' mode switch rewrote exam settings');
  const rows=safe(),hints=S.practiceHints(q),practice=S.patient(q),summary=candidateSummary(q);
  const delivered=S.deliveryItems(q);
  assert.equal(facts(delivered),snapshot,tag+' practice changed facts, source or selection');
  assert.equal(JSON.stringify(delivered.filter(guard)),fixed,tag+' practice changed registration, independent or closed items');
  assert(practice.includes('练习模式')&&practice.includes('【练习提示】'),tag);
  assert(!/考试全程不引导|病例难度|考试难度/.test(practice),tag+' exam rules leaked into practice');
  assert.equal(S.opening(q),initial,tag+' practice opening');
  assert(practice.includes('「'+S.opening(q)+'」'),tag+' missing practice opening');
  assert(hints.length>0,tag+' missing case-specific hints');
  const seen=new Set();
  for(const hint of hints){
   const c=rows.find(r=>r.id===hint.id);
   assert(c?.exam&&S.ready(c)&&!guard(c),tag+' invalid hint source '+hint.id);
   assert(!seen.has(c.id),tag+' duplicate hint '+c.id);seen.add(c.id);
   assert(hint.name?.trim()&&hint.cue?.trim()&&hint.question?.trim(),tag+' incomplete hint '+c.id);
   assert(/[？?]$/.test(hint.question.trim()),tag+' no question '+c.id);
   assert(!/[A-X]\d{2}\.\d{2}|评分标准|参考答案/.test(hint.cue+hint.question),tag+' exposed rubric');
   for(const part of [hint.cue,hint.question]){
    assert(practice.includes(part),tag+' preview not in prompt '+c.id);
    assert(!summary.includes(part),tag+' coaching in public summary '+c.id)
   }
   for(const edit of [t=>S.setExam(t,c.id,false),t=>S.write(t,c.id,{value:'教师已修订本项病例事实。'})]){
    const changed={...q,entries:{...q.entries},teaching:{...q.teaching}};
    edit(changed);
    const preview=S.practiceHints(changed),rules=S.lessonRules(changed).join('\n');
    assert(!preview.some(h=>h.id===c.id),tag+' revised fact still used as preset hint '+c.id);
    for(const part of [hint.cue,hint.question]){
     assert(!rules.includes(part),tag+' stale hint in prompt '+c.id);
    }
    invalidationChecks++;
   }
  }
  totalHints+=hints.length;hintCases.add(d.id);practiceChecks++;
  const previous={};
  for(const level of levels){
   S.setLesson(q,'exam');S.setDifficulty(q,level);
   const stored=safe(),visible=S.deliveryItems(q);
   assert.equal(q.teaching.level,level,tag);
   assert.equal(q.teaching.mode,'exam',tag);
   const oral=visible.filter(c=>!guard(c)),early=oral.filter(c=>c.mode==='opening');
   for(const c of oral){
    assert(Object.hasOwn(rank,c.mode)&&rank[c.mode]>=(previous[c.id]??0),tag+' nonmonotonic '+c.id);
    previous[c.id]=rank[c.mode];
   }
   if(level==='advanced'){
    assert.equal(early.length,0,tag+' advanced disclosure');
    assert.equal(S.opening(q),'您好，我准备好了。',tag)
   }else{
    assert(early.some(c=>c.id===chiefId),tag+' no chief complaint');
    assert(early.length<=(level==='basic'?2:1),tag+' too many opening facts');
    if(level==='standard')assert.equal(S.opening(q),initial,tag+' inconsistent default');
    for(const c of early.filter(c=>c.id!==chiefId)){
     assert(c.exam&&c.source===role&&S.ready(c),tag+' ineligible opening '+c.id);
     assert(!c.when.trim()&&!c.cue.trim(),tag+' conditional answer used as opener '+c.id);
     assert(c.value.length<=36&&!/[0-9%]|确诊|检查|诊断|化验|药|肿瘤|手术|月经|同房|性行为|阴道|避孕/.test(c.value),tag+' unsafe opening '+c.id);
     assert(!/剂量|隐私|性行为|暴力|虐待|自伤|自杀/.test(c.name),tag+' sensitive opening '+c.id)
    }
   }
   const key=level+'-'+early.length;counts[key]=(counts[key]||0)+1;
   const prompt=S.patient(q);
   assert(prompt.includes(S.difficulty[level])&&prompt.includes('考试模式'),tag+' '+level);
   assert(prompt.includes('考试全程不引导'),tag);
   assert(!/【练习提示】|可以这样问|允许引导时可用线索/.test(prompt),tag+' coaching in exam');
   for(const h of hints)assert(!prompt.includes(h.question),tag+' example question in exam '+h.id);
   assert(!stored.filter(c=>c.source==='document').some(c=>prompt.includes(S.keyText(c)+'｜')),tag);
   assert(prompt.includes('「'+S.opening(q)+'」'),tag+' missing exam opening');examChecks++;
   const entries=JSON.stringify(q.entries);
   S.setLesson(q,'practice');
   assert.equal(S.patient(q),practice,tag+' practice depends on '+level);
   assert.equal(JSON.stringify(q.entries),entries,tag+' switching to practice mutated exam');
   S.setLesson(q,'exam');
   assert.equal(q.teaching.level,level,tag+' lost exam level');
   assert.equal(JSON.stringify(q.entries),entries,tag+' lost exam settings');stabilityChecks++;
  }
 }
}
assert.equal(hintCases.size,cases.length);
assert.equal(examChecks,pairs*3);assert.equal(practiceChecks,pairs);

const q=startPlan(S.templates.get('copd')).p;
S.setLesson(q,'practice');
assert.equal(S.state(q,'amount').mode,'follow');
const prompt=S.patient(q);
assert(!S.opening(q).includes('黄'));
assert(!prompt.includes(S.state(q,'chief').value)&&prompt.includes(S.state(q,'color').value));
assert(prompt.includes('不能单发提示')&&prompt.includes('必须输出下列两行'));
assert.equal(S.patient(readPlan(q)),prompt);
const file=makeTeachingCase(q,{}, {mode:'revise',id:'copd',version:'1.2.0',dept:q.department,dx:S.definition(q).dx,chief:q.chief});
assert.equal(file.config.teaching.mode,'practice');
const reload=S.createFromTemplate(file.id,file.chiefs[0],file);
assert.equal(reload.teaching.level,'standard');
assert(S.patient(reload).includes('练习模式'));
assert.throws(()=>validateCase({...file,config:{...file.config,teaching:{mode:'tutor',level:'standard'}}}));
assert.throws(()=>S.validateImport({...q,teaching:{mode:'exam',level:'advanced',other:'bad'}}));

// Revoking an item, changing its source fact or closing disclosure must
// invalidate its original coaching text in both the preview and the export.
const amount=S.practiceHints(q).find(h=>h.id==='amount');
assert(amount&&prompt.includes(amount.cue)&&prompt.includes(amount.question));
for(const change of [
 t=>S.setExam(t,'amount',false),
 t=>S.setOpen(t,'amount',false),
 t=>S.setIncluded(t,'amount',false),
 t=>S.write(t,'amount',{value:'这次咳不出痰来。'})
]){
 const edited=readPlan(q);change(edited);
 for(const t of [edited,readPlan(edited)]){
  for(const old of [amount.cue,amount.question]){
   assert(!S.practiceHints(t).some(h=>h.cue===old||h.question===old),'stale example in preview');
   assert(!S.patient(t).includes(old),'stale example in patient script');
  }
 }
}
S.setLesson(q,'exam');S.write(q,'amount',{mode:'direct'});
assert.equal(q.teaching.level,'custom');
const adjusted=S.patient(q);
S.setLesson(q,'practice');
const resumed=readPlan(q);S.setLesson(resumed,'exam');
assert.equal(resumed.teaching.level,'custom');
assert.equal(S.state(resumed,'amount').mode,'direct');
assert.equal(S.patient(resumed),adjusted);

const proxy=S.create('custom');proxy.importedChart=true;
S.write(proxy,'B01.01',{mode:'family',exam:true,source:'family',value:'孩子有点喘。'});
S.setDifficulty(proxy,'standard');
assert.equal(S.opening(proxy),'孩子有点喘。');
assert(S.patient(proxy).includes('家属'));
const imported=S.create('custom');
imported.importedChart=true;
S.write(imported,'B01.01',{value:'脱敏模拟病史。'.repeat(30),source:'patient',mode:'direct',exam:true});
S.write(imported,'F02.01',{value:'已关闭',mode:'closed',exam:true});
S.setDifficulty(imported,'basic');
assert.equal(S.opening(imported),'您好，我准备好了。');
assert(!S.patient(imported).includes('已关闭'));
S.setLesson(imported,'practice');
assert(!S.patient(imported).includes('已关闭'));
assert(!S.practiceHints(imported).some(h=>h.id==='F02.01'));
console.log('Scenario checks passed',{cases:cases.length,chiefs:pairs,examChecks,practiceChecks,stabilityChecks,totalHints,invalidationChecks,counts});
