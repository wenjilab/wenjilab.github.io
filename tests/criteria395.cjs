// Invariants on the public catalogue and on a new teacher-created exercise.
// No network calls, real transcripts, user IDs or model replies are required.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(require('node:path').join(__dirname,'../offline.html')));
const {S,startPlan,WenjiAI,initSession,analyze,assessmentRows}=
 run('({S,startPlan,WenjiAI,initSession,analyze,assessmentRows})');
let fields=0,generated=0;
for(const d of S.templates.values()){
 const {p,custom}=startPlan(d);
 const list=WenjiAI.interviewRubric(p,custom);
 let prompts=0;
 for(const c of list){
  fields++;
  const actual=S.state(p,c.id);
  assert(c.minimum&&c.minimum.length<=2000);
  assert.equal(c.when,actual.when||'');
  assert.equal(c.source,actual.source);
  if(actual.minimum)assert.equal(c.minimum,actual.minimum);
  if(c.minimum.includes('【全表取证】'))prompts++;
  if(c.minimum.startsWith('充分标准仅为'))generated++;
 }
 assert(prompts<=1);
 assert(Buffer.byteLength(JSON.stringify(list))<64000);
}
const w=startPlan({schema:'aisp-case/1',id:'evidence-recheck',version:'1.0.0',kind:'custom',sort:10,
 dept:'自定义',dx:'日常生活访谈',chiefs:['健康随访'],openings:['您好。'],reporter:'patient',basis:'',refs:[],
 items:[['B07.02','入睡时的困难','症状','绝不可从模板传入模型的患者回答','patient'],
 ['B07.03','饮食的变化','症状','绝不可从模板传入模型的患者回答','patient']]});
const s=initSession('u-saved-assessment','问答','护生：今天早上吃过东西吗？\n患者：吃过了。');
s.complete=true;
const list=WenjiAI.interviewRubric(w.p,w.custom);
assert(list.some(c=>c.id==='B07.02'&&c.minimum.includes('按本项名称')));
assert(!JSON.stringify(list).includes('绝不可'));
const old=list.map(i=>({...i,minimum:''}));
const first={model:WenjiAI.defaultModel,version:'fixture',input:5,output:2,cost:0,items:old.map(c=>({
 id:c.id,subject:'unknown',ask:'none',q:[],a:[],state:'absent',quote:'',value:'',why:''}))};
s.hybrid={schema:'wenji-ai/1',scope:'interview',bind:WenjiAI.bind(w.p,s,old,true),first,at:'2027-01-01'};
assert.equal(analyze(w.p,s,w.custom).hybrid?.legacy,true);
assert(!analyze(w.p,{...s,complete:false},w.custom).hybrid);
s.hybrid.bind=WenjiAI.bind(w.p,s,list);
const current=analyze(w.p,s,w.custom);
assert.equal(current.hybrid.legacy,false);
assert.equal(assessmentRows(current).length,0);
assert(!analyze(w.p,{...s,raw:s.raw+'！'},w.custom).hybrid);
assert(!analyze(w.p,s,{...w.custom,'B07.02':{name:'醒来时的困难'}}).hybrid);
console.log('PASS: catalogue thresholds and source, teacher-added oral items, previous results, stale data and print boundaries',fields,generated);
