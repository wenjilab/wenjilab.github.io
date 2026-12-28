// Independent adverse examples. No provider calls and no production data.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(require('node:path').join(__dirname,'../offline.html')));
const {S,startPlan,analyze,assessmentRows,paperSheets,WenjiAI}=run('({S,startPlan,analyze,assessmentRows,paperSheets,WenjiAI})');
function transcript(id,pairs,complete=true){
 const w=startPlan(S.templates.get(id)),raw=pairs.map(([q,a,role='患者'])=>'护生：'+q+'\n'+role+'：'+a).join('\n');
 return analyze(w.p,{id:'u-proof',raw,manual:{},complete},w.custom)
}
const row=(o,id)=>o.rows.find(x=>x.id===id);
const printed=(o,id)=>assessmentRows(o).find(x=>x.id===id);
assert.equal(WenjiAI.defaultModel,'deepseek-v4.1-flash-1214');
const interview=[
 ['今天主要哪里不舒服？','最近四天晚上喘不上气。'],
 ['您平躺时会觉得喘吗？','平躺一会儿我就气喘。'],
 ['那您坐起来呢？','坐起来后气喘轻多了。']
];
const joined=transcript('heart-failure',interview),posture=row(joined,'H01.02');
assert.equal(posture.ask,'follow');
assert.equal(posture.information,'ok');
assert.deepEqual([...posture.askedTurns],[2,3]);
assert(posture.recordable);
assert.equal(printed(joined,'H01.02').value,interview[1][1]+'　'+interview[2][1]);
assert(paperSheets(joined).includes(interview[2][1]));
joined.turns[2].a='这句话已改变。';
assert(!printed(joined,'H01.02'));
const negative=transcript('heart-failure',[
 ['您平躺时觉得喘吗？坐起来后呢？','我说不准平躺时是不是更喘，也说不清坐起来有没有缓解。']
]);
const unsure=row(negative,'H01.02');
assert.equal(unsure.ask,'direct');
assert.equal(unsure.information,'unknown');
assert.equal(unsure.status,'partial');
assert.equal(unsure.recordable,false);
assert(!printed(negative,'H01.02'));
const contact=['如果有紧急情况，联系谁？姓名和关系？','联系我姐姐刘冬。'];
const support='K04.03',alone=transcript('depression',[contact]);
assert.equal(row(alone,support).ask,'none');
assert.equal(row(alone,support).information,'absent');
assert(!printed(alone,support));
assert.equal(row(transcript('depression',[contact],false),support).status,'skip');
const changed=transcript('heart-failure',[
 ['您躺下时会喘吗？','一躺下就喘不过气。'],
 ['那您坐起来呢？','刚才说错了，我躺下不喘，坐起来就喘。']
]);
assert(!printed(changed,'H01.02'));
const eye=transcript('age-related-cataract',[
 ['是什么原因来医院？','我有两个月看东西模糊了。'],
 ['遇到什么光线您最难受？','夜里路边车灯正冲着眼睛。'],
 ['这时眼睛有什么感觉？','被灯光一照就特别刺眼。']
]);
assert.equal(printed(eye,'chief').value,'我有两个月看东西模糊了。');
console.log('PASS question acts, multi-turn report integrity, uncertainty, topic boundaries, corrections and chief complaint.');
