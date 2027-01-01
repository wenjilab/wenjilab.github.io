// Run after build.py. Keep the original rules under test even if the active
// catalog overrides a case. These are published synthetic teaching fixtures.
const assert=require('node:assert/strict');
const path=require('node:path');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(path.join(__dirname,'../offline.html')));
const {S,clinicalRules,clinicalBank,startPlan,analyze,toText,assessmentRows,paperSheets,
 makeTeachingCase,decodePlan,fullPlan,initSession,nextCaseVersion,sample}=run(`({
 S,clinicalRules,clinicalBank,startPlan,analyze,toText,assessmentRows,paperSheets,
 makeTeachingCase,decodePlan,fullPlan,initSession,nextCaseVersion,sample})`);
const original=require('../cases/revisions-20261226.bundle.json');
const clone=x=>JSON.parse(JSON.stringify(x));
const input=ts=>({id:'u-revision',raw:toText(ts),complete:true,manual:{}});
const row=(x,key)=>x.rows.find(r=>r.id===key);
const printed=(x,key)=>assessmentRows(x).find(r=>r.id===key);
const teacher=(q,a,role='患者')=>({q,a,role});
const facts=(d)=>d.items.filter(it=>it[4]!=='document').map(([id,label,,fact,source])=>
 teacher(label+'？',d.id==='hemorrhoids'&&id==='G01.01'?'平时我大便两三天一次，最近解大便要用力。':fact,source==='family'?'家属':'患者'));
const compare=x=>clone([x.rows.map(({id,status,evidence,value,row})=>[id,status,evidence,value,row]),
 assessmentRows(x).map(({id,row,evidence,value})=>[id,row,evidence,value])]);
const revise=(w,overrides={})=>{
 const d=S.definition(w.p);
 return clone(makeTeachingCase(w.p,w.custom,{mode:'revise',id:d.id,version:nextCaseVersion(d),
  dept:d.dept,dx:d.dx,chief:w.p.chief,change:'修订测试',...overrides}))
};
let tested=0,oral=0;
assert.equal(clinicalRules.size,43);
for(const d of original){
 if(!clinicalRules.has(d.id)&&d.id!=='copd')continue;
 S.templates.set(d.id,d);
 const w=startPlan(d),isCOPD=d.id==='copd';
 const questions=isCOPD?sample(true):facts(d);
 const s=input(questions),before=analyze(w.p,s);
 // One untouched round trip, then a second revision of the revised template.
 const r1=revise(w);
 assert.equal(r1.version,'1.1.1');
 const w1=startPlan(r1);
 S.templates.set(d.id,r1);
 const r2=revise(w1,{version:'1.2.0',dx:d.dx+'（教学修订）'});
 const after=analyze(startPlan(r2).p,s);
 assert.deepEqual(compare(analyze(w1.p,s)),compare(before),d.id+' revised checklist');
 assert.deepEqual(compare(after),compare(before),d.id+' repeat revision');
 assert.deepEqual(compare(analyze(w.p,s)),compare(before),d.id+' original snapshot');
 const unrelated=clone(r1);unrelated.id='new-'+d.id;
 const out=analyze(startPlan(unrelated).p,s);
 assert(!out.rows.some(r=>r.status==='ok'||r.status==='partial'),d.id+' copied case');
 assert.equal(assessmentRows(out).length,0,d.id+' unsupported copy must not use a different extractor');
 const major=clone(r1);major.version='2.0.0';
 const majorOut=analyze(startPlan(major).p,s);
 assert(!majorOut.rows.some(r=>r.status==='ok'||r.status==='partial'),d.id+' new major version');
 if(isCOPD){
  assert.equal(row(after,'amount').status,'ok');
  assert(printed(after,'amount'));
  for(const patch of [{minimum:'新的评分标准'},{when:'另订追问条件'},{cue:'另一条提示'}]){
   const v=clone(r1);Object.assign(v.config.entries.amount,patch);
   const check=analyze(startPlan(v).p,s);
   assert.equal(row(check,'amount').status,'review');assert(!printed(check,'amount'));
   assert.equal(row(check,'ease').status,'ok');
  }
  continue
 }
 assert(clinicalBank(r1),d.id+' must retain matching rules');
 assert(clinicalBank(r2));
 const items=d.items.filter(it=>it[4]!=='document');
 assert.deepEqual(Object.keys(clinicalRules.get(d.id)).sort(),items.map(x=>x[0]).sort(),d.id+' reviewed item set');
 const omitted=analyze(w1.p,input(questions.slice(1)));
 const unknown=analyze(w1.p,input(questions.map(t=>({...t,a:'不清楚。'}))));
 const wrongSpeaker=analyze(w1.p,input(questions.map(t=>({...t,role:t.role==='家属'?'患者':'家属'}))));
 assert(!printed(omitted,items[0][0]),d.id+' missing item');
 assert.equal(assessmentRows(unknown).length,0,d.id+' uncertain responses');
 assert.equal(assessmentRows(wrongSpeaker).length,0,d.id+' wrong speaker');
 for(const [i,[code]] of items.entries()){
  const scored=row(after,code),entry=printed(after,code);
  assert(['ok','partial'].includes(scored.status),d.id+' '+code+' missing evidence');
  assert.deepEqual([...scored.evidence],[i+1],d.id+' '+code+' wrong turn');
  assert.equal(entry.value,questions[i].a);
  oral++
 }
 tested++;
}
assert.equal(tested,42);assert.equal(oral,263);
// The other released cases have general information and chief complaint
// support only. They must neither lose that support nor gain specialty rules.
let general=0;
for(const d of [...original,...['medicine','surgery','family-care','specialties'].flatMap(group=>
 require('../cases/'+group+'-20261226.bundle.json'))]){
 if(d.kind==='copd'||clinicalRules.has(d.id))continue;
 S.templates.set(d.id,d);
 const v=revise(startPlan(d)),role=d.reporter==='family'?'家属':'患者';
 const out=analyze(startPlan(v).p,input([teacher('患者叫什么名字？','王小宁。',role),teacher('这次主要哪里不舒服？','昨天上午开始一直头痛。',role)]));
 assert(!clinicalBank(v));
 assert.equal(printed(out,'A01.01')?.value,'王小宁',d.id+' profile');
 assert.equal(printed(out,'chief')?.value,'昨天上午开始一直头痛。',d.id+' complaint');general++
}
assert.equal(general,128);
const base=original.find(x=>x.id==='lgib');
S.templates.set(base.id,base);
const w=startPlan(base),id='G01.02',other='G02.03';
const speech=teacher('您看到的血是什么颜色？和大便混在一起吗？上一次见血是什么时候？','鲜红的，血就混在大便里，最后一次是今天早上。');
const utterances=[speech,facts(base)[1],teacher('您叫什么名字？','我叫王小宁。')];
const s=input(utterances);
const stdName=S.state(w.p,id).name;
S.write(w.p,id,{value:'改过病例设定的回答，禁止自动填入病历。'});
w.custom[id]={name:stdName,ask:'请说说便血颜色、与大便的关系和最近一次见血的时间。'};
const d=revise(w);
const p=startPlan(d).p;
const a=analyze(p,s);
assert.equal(row(a,id).status,'ok');assert(printed(a,id));assert.equal(row(a,'A01.01').status,'ok');
assert(paperSheets(a).includes(speech.a));assert(!paperSheets(a).includes('改过病例设定'));
const part=analyze(p,input([{...speech,a:'鲜红的，血就混在大便里。'}]));
assert.equal(row(part,id).status,'partial');assert(paperSheets(part).includes('待补问'));
const missing=analyze(p,input(utterances.slice(1)));
assert.equal(row(missing,id).status,'review');assert(!printed(missing,id));assert(!paperSheets(missing).includes(speech.a));
assert(!printed(analyze(p,s,{[id]:{name:'改成另一个问题'}}),id));
assert(!printed(analyze(p,{...s,manual:{[id]:{status:'review',turn:1}}}),id));
for(const edit of [
 v=>v.config.custom[id].name='改成另一个问题',
 v=>v.config.entries[id].minimum='增加新的最低要求',
 v=>v.config.entries[id].when='另设追问条件',
 v=>v.config.entries[id].cue='另设提示线索',
 v=>v.config.entries[id].source='family',
 v=>v.items.find(t=>t[0]===id)[1]='改成另一个问题',
 v=>v.items.find(t=>t[0]===id)[4]='family',
]){
 const v=clone(d);edit(v);
 const check=analyze(startPlan(v).p,s);
 assert(!printed(check,id));assert(!['ok','partial'].includes(row(check,id).status));
 assert.equal(row(check,other).status,row(a,other).status);
 assert(printed(check,other),'another unchanged rubric must remain usable')
}
// A genuinely new checklist item is never auto-awarded. Its identifier can
// position the teacher on an answer, and an explicit review can confirm it.
const extension=clone(d),extra='X01.FOLLOW_UP';
extension.config.lists=[{schema:'wenji-checklist/1',id:'supplement',version:'1.0.0',dept:'通用',name:'测试清单',
 items:[{code:extra,name:'补充信息',source:'patient',mode:'direct',row:10,minimum:'需说明时间',when:'',cue:'',ask:''}]}];
extension.config.entries[extra]={exam:true,mode:'direct',source:'patient',row:10,value:'设定值不得回填'};
const extended=startPlan(extension).p;
const customInput=input([...utterances,teacher('[X01.FOLLOW_UP] 还有什么要补充吗？','昨天上午还有一件事。')]);
const extraResult=analyze(extended,customInput);
assert.equal(row(extraResult,id).status,'ok');
assert.equal(row(extraResult,extra).status,'review');assert.deepEqual([...row(extraResult,extra).context],[4]);
assert(!printed(extraResult,extra));assert(!paperSheets(extraResult).includes('设定值不得回填'));
const signed=analyze(extended,{...customInput,manual:{[extra]:{status:'ok',turn:4}}});
assert.equal(printed(signed,extra).value,'昨天上午还有一件事。');
const earlier=startPlan(base);
const session=initSession('u-history','历史问答',s.raw);
session.manual[id]={status:'review',turn:1,note:'保留旧版复核'};
earlier.sessions.push(session);earlier.sid=session.id;
const backup=clone(fullPlan(earlier));backup.versions.rules='clinical-20261227';
S.templates.set(d.id,d);
const reopened=decodePlan(backup);
assert.equal(S.definition(reopened.p).version,'1.1.0');assert.equal(reopened.sessions[0].raw,s.raw);
assert.equal(row(analyze(reopened.p,reopened.sessions[0]),id).reason,'教师复核 · 保留旧版复核');
console.log('Revision checks passed:',tested,'specialty templates + COPD,',oral,'specialty answers,',general,'general profiles, repeat export, omissions, sources, changed questions, unrelated copies, frozen history and paper.');
require('./checklist_merge.cjs');
require('./model_primary.cjs');

require('./thyroid.cjs');
require('./evidence393.cjs');
require('./criteria394.cjs');
require('./criteria395.cjs');
require('./evidence395.cjs');
require('./record395.cjs');
require('./facets396.cjs');
