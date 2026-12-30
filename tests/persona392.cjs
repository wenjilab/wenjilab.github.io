// Run after python3 build.py. These assertions concern generated instructions,
// not the behaviour or accuracy of any external language model.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts());
const {S,personaGroups,personaInstructions,readPersona,personaChange,p,personaPanel,candidateSummary,fullPlan,decodePlan}=
 run('({S,personaGroups,personaInstructions,readPersona,personaChange,p,personaPanel,candidateSummary,fullPlan,decodePlan})');
const normal=readPersona();
const q=S.createFromTemplate('copd',S.templates.get('copd').chiefs[0]);
const original=S.patient(q);
assert.equal(q.persona,undefined);
assert.match(original,/语言 · 日常口语[\s\S]*神态 · 自然[\s\S]*心情 · 平静/);
assert.equal(S.patient(S.validateImport(JSON.parse(JSON.stringify(q)))),original);
const outside=t=>[S.collection(t),S.author(t),S.reference(t),candidateSummary(t)];
const rest=outside(q);
const previousEntries=JSON.stringify(q.entries);
let combinations=0;
for(const language of Object.keys(personaGroups.language[1])){
 for(const expression of Object.keys(personaGroups.expression[1])){
  for(const mood of Object.keys(personaGroups.mood[1])){
   q.persona={language,expression,mood};
   const selected=personaInstructions(q);
   for(const [name,[,options]] of Object.entries(personaGroups)){
    for(const [key,[,rule]] of Object.entries(options))assert.equal(selected.includes(rule),q.persona[name]===key);
   }
   const prompt=S.patient(q);
   assert(prompt.includes(selected));
   assert.equal(prompt.replace(selected,personaInstructions({...q,persona:normal})),original);
   assert.deepEqual(outside(q),rest);
   combinations++;
  }
 }
}
assert.equal(JSON.stringify(q.entries),previousEntries);
assert.equal(combinations,64);
const modified={language:'slow',expression:'serious',mood:'anxious'};
const proxy=S.create('custom');
proxy.importedChart=true;
S.write(proxy,'B01.01',{source:'family',mode:'family',exam:true,value:'孩子今天有点不舒服。'});
for(const t of [q,proxy]){
 t.persona=modified;
 for(const mode of ['practice','basic','standard','advanced']){
  S.setLesson(t,mode==='practice'?'practice':'exam');
  if(mode!=='practice')S.setDifficulty(t,mode);
  const saved=JSON.parse(JSON.stringify(fullPlan({p:t,sessions:[],custom:{}})));
  const reopened=decodePlan(saved).p;
  assert.equal(S.patient(reopened),S.patient(t));
  assert(S.patient(t).includes(t===proxy?'家属表现（仅用于代述者':'患者表现（仅用于交流）'));
  assert.match(S.patient(t),/心情 · 焦虑/);
  assert(S.patient(t).includes(mode==='practice'?'练习模式':'考试全程不引导'));
 }
}
for(const malformed of [null,'焦虑',[],{},Object.create(modified),{...modified,extra:1},{...modified,language:'__proto__'},{...modified,mood:'toString'},{...modified,expression:'<script>'}]){
 assert.throws(()=>S.validateImport({...q,persona:malformed}),/语言、神态和心情/);
}
assert.equal((personaPanel().match(/ checked/g)||[]).length,3);
assert.match(personaPanel(),/正常患者/);
assert(!personaChange({dataset:{persona:'mood'},value:'invalid',checked:true}));
assert(personaChange({dataset:{persona:'mood'},value:'low',checked:true}));
assert.match(personaPanel(),/value="low" checked/);
assert.match(personaPanel(),/resetPersona/);
assert.match(S.patient(p()),/心情 · 低落/);
assert(!personaChange({dataset:{persona:'mood'},value:'low',checked:true}));
console.log('Checked',combinations,'persona combinations, proxy, old plans, both teaching modes, import and prompt isolation.');
