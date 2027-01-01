// No network or patient data. Exercise the shipped catalogue, evidence guard,
// pre-upgrade browser record and printed short-answer context.
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(process.argv[2]||require('node:path').join(__dirname,'../offline.html')));
const {S,startPlan,WenjiAI,initSession,analyze,recordText,oralCriteria,checkOralEvidence}=
 run('({S,startPlan,WenjiAI,initSession,analyze,recordText,oralCriteria,checkOralEvidence})');
let fields=0;
for(const d of S.templates.values()){
 const {p,custom}=startPlan(d);
 const items=WenjiAI.interviewRubric(p,custom);
 for(const c of items){
  ++fields;
  assert(c.minimum&&c.minimum.trim(),d.id+' / '+c.id);
  const actual=S.state(p,c.id);
  assert(actual.source!=='document'&&c.source===actual.source);
  if(actual.minimum)assert.equal(c.minimum,actual.minimum);
  if(actual.value?.length>=7)assert(!c.minimum.includes(actual.value),d.id);
  assert(!oralCriteria(d,{...c,name:'新标题'}));
  assert(!oralCriteria({...d,version:'888.0.0'},c));
  assert(!oralCriteria(d,{...c,when:'其他条件'}));
  assert(!oralCriteria(d,{...c,source:c.source==='family'?'patient':'family'}))
 }
}
function audit(name,source,q,a){
 const m={id:'C01.02',subject:'self',ask:'direct',a:[1],q:[1],quote:a,value:a,why:'',state:'ok'};
 return checkOralEvidence({id:m.id,name,source},m,[{id:1,q,a,role:source==='family'?'家属':'患者'}]).state
}
assert.equal(audit('既往头痛史','patient','本次哪天开始？','昨儿没疼，今天疼。'),'conflict');
assert.equal(audit('既往头痛史','patient','以前反复头疼吗？','我以前也犯过。'),'ok');
assert.equal(audit('当时有无抖动','family','全身抽搐吗？','没看见全身抽。'),'conflict');
assert.equal(audit('当时有无抖动','family','手脚抖吗？','手抖过，没全身抽。'),'ok');
assert.equal(audit('相关既往病史与经历','patient','用药了吗？','没有，没吃药。'),'conflict');
assert.equal(audit('辅具使用','patient','下楼打几分？','七分，扶着栏杆。'),'conflict');
assert.equal(audit('辅具使用','patient','用拐杖吗？','用，偶尔还得扶栏杆。'),'ok');
const row={ai:{},spoken:true,code:'I03.03',parts:[{turn:1,text:'七分。'},{turn:2,text:'三分。'}],
           value:'七分。　三分。',askedTurns:[1,2]};
const ctx={turns:[{id:1,q:'坐着的时候？',a:'七分。'},{id:2,q:'躺下呢？',a:'三分。'}]};
assert.equal(recordText(row,ctx),'〔问及坐位〕七分。　〔问及卧位〕三分。');
assert.equal(recordText({...row,askedTurns:[]},ctx),row.value);
assert.equal(recordText({...row,id:'B01.01',parts:[row.parts[0]]},ctx),'〔问：坐着的时候？〕答：七分。');
const w=startPlan(S.templates.get('epilepsy'));
const s=initSession('u-legacy-test','旧清单','护生：现在什么感觉？\n患者：我记不清了。');
const rub=WenjiAI.rubric(w.p,w.custom).filter(c=>WenjiAI.interviewRubric(w.p,w.custom).some(t=>t.id===c.id));
assert.notEqual(WenjiAI.bind(w.p,s,rub),WenjiAI.bind(w.p,s,WenjiAI.interviewRubric(w.p,w.custom)));
const first={model:WenjiAI.defaultModel,version:'fixture',input:1,output:1,cost:0,items:rub.map(c=>({id:c.id,subject:'unknown',ask:'none',q:[],a:[],state:'absent',quote:'',value:'',why:''}))};
s.hybrid={schema:'wenji-ai/1',scope:'interview',bind:WenjiAI.bind(w.p,s,rub),first,at:'2027-01-01'};
assert.equal(analyze(w.p,s,w.custom).hybrid?.legacy,true);
assert(!analyze(w.p,{...s,raw:s.raw+'啊'},w.custom).hybrid);
console.log('PASS',S.templates.size,fields,'default interview criteria, manual overrides, history, short answers and saved results');
