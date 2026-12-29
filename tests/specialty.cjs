// Synthetic speech only. Check the production parser, scoring and paper path
// together. A new edition of a template must not inherit stale clinical rules.
const assert=require('node:assert/strict');
module.exports=function checkClinical(run){
 const {S,analyze,assessmentRows,paperSheets,clinicalRules,clinicalBank,clinicalFieldMatches,startPlan,toText}=run(
  '({S,analyze,assessmentRows,paperSheets,clinicalRules,clinicalBank,clinicalFieldMatches,startPlan,toText})');
 const assess=(p,ts,manual={},complete=true)=>analyze(p,{id:'u-clinical',raw:toText(ts.map(([q,a,role='患者'])=>({q,a,role}))),complete,manual});
 const row=(result,key)=>result.rows.find(r=>r.id===key);
 const filled=(result,key)=>assessmentRows(result).find(r=>r.id===key);
 const plan=id=>startPlan(S.templates.get(id)).p;
 // Revised case files may deliberately omit an item, restrict its speaker
 // or replace its rubric. Original coverage is enforced in revisions.cjs.
 const applies=(p,key)=>{
  const d=S.definition(p),c=S.state(p,key);
  return c?.exam&&c.value&&c.mode!=='closed'&&clinicalFieldMatches(d,c,d.config?.custom)
 };
 let checked=0;
 for(const [id,rules] of clinicalRules){
  const d=S.templates.get(id);
  if(!d||!clinicalBank(d))continue;
  const p=plan(id);
  const expected=d.items.filter(x=>x[4]!=='document').map(x=>x[0]).sort();
  if(d.version==='1.1.0'&&!d.config)assert.deepEqual(Array.from(Object.keys(rules)).sort(),Array.from(expected),id+' rule coverage');
  const questions=d.items.filter(x=>x[4]!=='document').map(x=>[x[1]+'？','我不太清楚。',x[4]==='family'?'家属':'患者']);
  const x=assess(p,questions);
  assert(!x.rows.some(r=>r.status==='ok'||r.value),id+' unknown');
  assert.equal(assessmentRows(x).length,0,id+' printed an unknown');
  assert(!clinicalBank({...d,version:'999.0.0'}));
  checked+=Object.keys(rules).filter(key=>applies(p,key)).length
 }
 const cases=[
  ['lgib','G01.02','您看到的血是什么颜色？和大便混在一起吗？上一次见血是什么时候？','鲜红的，血就混在大便里。','partial'],
  ['sudden-hearing-loss','B02.03','最早什么时候发现听力有变化？是突然发生的吗？','昨天早晨一睡醒，突然就发现听不清了。','ok'],
  ['ischemic-stroke','C04.04','抗凝药最近一回是何时服的？','前一天晚上九点钟。','ok'],
  ['ischemic-stroke','C04.04','您最后一次用抗凝药是什么时候？','早上六点我去了菜市场。','review'],
  ['ischemic-stroke','C04.04','您最后一次用抗凝药是什么时候？','我父亲每天早上九点吃药。','review'],
  ['depression','K04.03','紧急联系人叫什么，和患者什么关系？','周兰（母亲）。','review'],
  ['depression','K01.04','有没有伤害自己或结束生命的打算？','明天打算和朋友去逛街。','review'],
  ['ureteric-stone','G04.03','小便是什么颜色？','我买了件黄色的衣服。','review'],
  ['chronic-low-back-pain','I03.02','近来有没有摔跤、磕着腰或者受过别的外伤？','最近没摔过跤，腰也没撞过。','review'],
  ['mild-head-injury','A04.03','当时谁在旁边，能补充受伤经过吗？','家里人当时就在门口，可以请他们补充。','ok']
 ];
 for(const [id,key,q,a,status] of cases){
  if(!clinicalBank(S.templates.get(id)))continue;
  const p=plan(id);if(!applies(p,key))continue;
  const result=assess(p,[[q,a]]);
  assert.equal(row(result,key).status,status,id+' '+q);
  const entry=filled(result,key);
  if(status==='review'){assert(!entry);continue}
  assert.equal(entry.value,a);assert.equal(entry.evidence[0],1);
  const page=paperSheets(result);
  assert(page.includes(a));if(status==='partial')assert(page.includes('待补问'));
  for(const bad of [[[q,'不知道。']],[[q,a,'家属']],[[q,'（听不清）']],[['你好。',a]]]){
   const o=assess(p,bad);assert(!filled(o,key));assert.notEqual(row(o,key).status,'ok')
  }
  assert(!filled(assess(p,[[q,a]],{[key]:{status:'review',turn:1}}),key));
  p.entries[key].minimum='由教师另外定义的标准';
  assert(!filled(assess(p,[[q,a]]),key))
 }
 if(clinicalBank(S.templates.get('neonatal-jaundice'))&&!S.templates.get('neonatal-jaundice').config){
  const p=plan('neonatal-jaundice');
  const answer=['孩子叫什么名字？','孩子叫王小宁。','家属'];
  const x=assess(p,[answer,['孩子现在多大了？','刚满3天。','家属'],['这次孩子主要哪里不舒服？','今天早上看见脸有些黄。','家属']]);
  assert.equal(filled(x,'A01.01').value,'王小宁');
  assert.equal(filled(x,'A01.03').value,'3天');
  assert.equal(filled(x,'chief').source,'family');
  assert(!paperSheets(x).includes('本人陈述'));
  assert.equal(row(x,'A03.02').status,'skip');
  assert(!filled(assess(p,[answer,['孩子叫什么名字？','孩子叫李明。','家属']]),'A01.01'));
  assert(!filled(assess(p,[['孩子叫什么名字？','我叫李华。','家属']]),'A01.01'));
  assert.equal(row(assess(p,[answer],{},false),'A01.03').status,'document');
  p.entries['A01.01'].exam=false;
  assert(filled(assess(p,[answer]),'A01.01')?.supplement);
  p.entries['A01.01'].mode='closed';assert(!filled(assess(p,[answer]),'A01.01'))
 }
 console.log('Specialty checks passed:',checked,'active oral items, unknowns, sources, omissions, conflicts, paper and overrides')
};
