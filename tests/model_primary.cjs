// Offline regression. The synthetic template has no diagnosis-specific local
// rules. Its scripted model replies never require a provider or a browser.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(path.join(__dirname,'../offline.html')));
const {startPlan,initSession,analyze,WenjiAI,assessmentRows,paperSheets,counts}=
 run('({startPlan,initSession,analyze,WenjiAI,assessmentRows,paperSheets,counts})');
const sleep='B07.02',food='B07.03',weight='B07.06',bowel='B07.04',exam='P06.01';
const templateOnly='模板占位，禁止抄入问诊记录';
const w=startPlan({
 schema:'aisp-case/1',id:'custom-model-test',version:'1.0.0',kind:'custom',sort:100,
 dept:'综合科',dx:'睡眠与日常活动',chiefs:['夜间难以入睡'],openings:['睡得不踏实。'],
 reporter:'patient',basis:'',refs:[],items:[
  [sleep,'入睡困难的表现与持续时间','症状',templateOnly,'patient'],
  [food,'食欲变化和每日进食量','症状',templateOnly,'patient'],
  [weight,'体重变化','症状',templateOnly,'patient'],
  [bowel,'大便变化','症状',templateOnly,'patient'],
  [exam,'查体','资料',templateOnly,'document']
 ]
});
const conversation=[
 ['夜里睡得怎么样？','能把窗户关一下吗？'],
 ['您刚说晚上睡不好，怎么个不好法，有多久了？','有两周了，躺下很久睡不着。'],
 ['胃口怎么样，每天能吃多少？','胃口小了。'],
 ['最近体重有什么变化？','我不知道。']
];
const raw=conversation.map(([q,a])=>'护生：'+q+'\n患者：'+a).join('\n');
const newSession=()=>initSession('u-primary','模拟问诊',raw);
const rubric=()=>WenjiAI.rubric(w.p,w.custom);
assert.deepEqual(Array.from(rubric(),x=>x.id).sort(),[sleep,food,weight,bowel].sort());
const row=(out,id)=>out.rows.find(r=>r.id===id);
const printed=(out,id)=>assessmentRows(out).find(r=>r.id===id);
const evaluate=s=>analyze(w.p,s,w.custom);
const reply=n=>conversation[n-1][1];
const local=evaluate(newSession());
assert.equal(local.turns.length,conversation.length);
assert.notEqual(row(local,sleep).status,'ok');
assert(!printed(local,sleep));

function session(override={},complete=true){
 const s=newSession();
 s.complete=complete;
 const items=[
  {id:sleep,ask:'follow',q:[1,2],a:[2],state:'ok',quote:reply(2),value:'躺下很久睡不着',...override},
  {id:food,ask:'direct',q:[3],a:[3],state:'partial',quote:reply(3),value:'胃口小了'},
  {id:weight,ask:'direct',q:[4],a:[4],state:'unknown',quote:reply(4),value:''},
  {id:bowel,ask:'none',q:[],a:[],state:'absent',quote:'',value:'',subject:'unknown'}
 ].map(x=>({subject:'self',why:'测试用模拟判读',...x})).reverse();
 // Deliberately return a different row order so matching must use item IDs.
 const first={model:WenjiAI.defaultModel,version:'offline-test',input:1,output:1,cost:0,items};
 s.hybrid={schema:'wenji-ai/1',first,at:'2026-12-29',bind:WenjiAI.bind(w.p,s,rubric())};
 return s
}
const s=session(),snapshot=JSON.stringify(s.hybrid);
const out=evaluate(s),r=row(out,sleep);
assert(out.hybrid);
assert.equal(r.status,'ok');
assert.equal(r.ask,'follow');
assert.deepEqual([...r.askedTurns],[1,2]);
assert.deepEqual([...r.evidence],[2]);
assert.equal(row(out,food).status,'partial');
assert.equal(row(out,weight).status,'partial');
assert.equal(row(out,weight).information,'unknown');
assert.equal(row(out,bowel).status,'miss');
assert.equal(row(out,exam).status,'document');
const score=counts(out.rows);
assert.deepEqual([score.ok,score.partial,score.miss,score.review,score.document],[1,2,1,0,1]);
for(const id of [weight,bowel,exam])assert(!printed(out,id));
assert(!paperSheets(out).includes(templateOnly));
assert.equal(JSON.stringify(s.hybrid),snapshot);
assert(!['miss','ok'].includes(row(evaluate(session({},false)),bowel).status));
// An off-topic reply still proves that the student asked a question.
const unanswered=evaluate(session({ask:'direct',q:[1],a:[1],state:'absent',quote:'',value:''}));
assert(!['miss','ok'].includes(row(unanswered,sleep).status));
assert(!printed(unanswered,sleep));
const volunteered=evaluate(session({ask:'volunteer',q:[]}));
assert.deepEqual([...row(volunteered,sleep).askedTurns],[]);
assert(!['direct','follow'].includes(row(volunteered,sleep).ask));

// Both IDs and verbatim citations must resolve within this transcript.
for(const change of [
 {quote:'这段回答并不存在。'},
 {a:[3]},
 {q:[99]},
 {a:[99]},
 {q:[]},
 {subject:'other'},
 {state:'conflict',value:''},
 {id:food}
]){
 const held=evaluate(session(change));
 assert.notEqual(row(held,sleep).status,'ok',JSON.stringify(change));
 assert(!printed(held,sleep),JSON.stringify(change));
}
assert.equal(row(evaluate(session({state:'conflict',value:''})),sleep).status,'review');
const wrongRole=session();
wrongRole.raw=wrongRole.raw.replace('患者：'+reply(2),'家属：'+reply(2));
wrongRole.hybrid.bind=WenjiAI.bind(w.p,wrongRole,rubric());
const wrongSource=evaluate(wrongRole);
assert.notEqual(row(wrongSource,sleep).status,'ok');
assert(!printed(wrongSource,sleep));
// A plausible but unsupported number in the summary must never be printed.
const ungrounded='已失眠99年';
const untrusted=evaluate(session({value:ungrounded}));
assert(!paperSheets(untrusted).includes(ungrounded));
assert(!assessmentRows(untrusted).some(x=>x.value.includes(ungrounded)));
for(const change of [t=>t.raw+=' ',t=>t.complete=false,t=>t.hybrid.bind='']){
 const stale=session();
 change(stale);
 const result=evaluate(stale);
 assert(!result.hybrid);
 assert.notEqual(row(result,sleep).status,'ok');
 assert(!printed(result,sleep));
}
const revised=session();
w.custom[sleep]={name:'入睡情况及白天精神状态'};
assert(!evaluate(revised).hybrid);
delete w.custom[sleep];
const teacher=session();
teacher.manual[sleep]={status:'partial',turn:2,note:'需补问'};
teacher.manual[bowel]={status:'review',note:'保留人工复核'};
const reviewed=evaluate(teacher);
assert(row(reviewed,sleep).reviewed);
assert.equal(row(reviewed,sleep).status,'partial');
assert.equal(row(reviewed,bowel).status,'review');
assert(row(reviewed,bowel).reviewed);
console.log('PASS model-led decisions, evidence, local counts, fragments, stale results, paper safeguards and teacher overrides.');
