'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts());
const {S,startPlan}=run('({S,startPlan})'),d=S.templates.get('copd');
let checked=0;
for(const chief of d.chiefs)for(const mode of ['practice','basic','standard','advanced','legacy']){
 const make=()=>{
  const q=startPlan(d,chief).p;
  if(mode==='legacy'){delete q.teaching;delete q.encounterKey}
  else if(mode==='practice')S.setLesson(q,mode);
  else S.setDifficulty(q,mode);
  return q
 };
 const q=make(),original=S.state(q,'chief').value;
 const initial=S.patient(q);
 if(mode!=='legacy'){
  assert(!initial.includes(original)&&initial.includes(S.state(q,'color').value));
  assert(initial.includes('痰的有无、颜色、稀稠、多少、排出难易五项严格分开'));
  assert(initial.includes('静息状态')&&initial.includes('支数不代表次数'));
  if(mode!=='practice')assert(initial.includes('不能举例、提供选项'));
  if(['standard','advanced'].includes(mode))assert(initial.includes('整轮只答「走动的时候喘得厉害。'));
 }
 assert.equal(S.state(q,'chief').value,original);
 S.setOpen(q,'color',false);
 assert.doesNotMatch(S.patient(q),/变黄|黄色的/);
 S.setOpen(q,'color',true);
 assert(S.patient(q).includes(S.state(q,'color').value),'restore the separate answer');
 assert.equal(S.state(q,'chief').value,original,'the complete source is preserved for the teacher');
 for(const [source,via] of [['patient','direct'],['family','family'],['document','document']]){
  const plan=make();
  S.write(plan,'color',{source,mode:via,value:'痰还是白色的。'});
  const before=JSON.stringify(plan),out=S.patient(plan);
  assert.doesNotMatch(out,/变黄|黄色的/);
  assert(out.includes('痰还是白色的。')&&out.includes(original.split('，')[0]));
  if(source==='document')assert(!out.split('六、体格检查与客观资料')[0].includes('痰还是白色的。'));
  assert.equal(JSON.stringify(plan),before,'prompt generation must not edit the plan');
  S.write(plan,'chief',{source,mode:via});
  assert.doesNotMatch(S.patient(plan),/变黄|黄色的/);
  S.write(plan,'chief',{value:'我这两天咳嗽，没法好好睡。'});
  assert(S.patient(plan).includes('我这两天咳嗽，没法好好睡。'));
  checked++;
 }
}
console.log('No obsolete COPD complaint in '+checked+' revised prompts, both chief complaints and all sources.');
