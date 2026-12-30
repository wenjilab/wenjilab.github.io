// Reproduce the patient script through normal import, without example IDs.
// Added turns are fictional teaching responses, never patient data.
const assert=require('node:assert/strict');
module.exports=function checkCOPD(run){
 const {base,plan,analyze,toText,counts,eligible,paperEntries,paperSheets,assessmentRows}=run(`({
  base:sample(),plan:startPlan({...DEMO_TEMPLATE,profile:{min:70,max:75,unit:'岁',sex:'男'}}).p,
  analyze,toText,counts,eligible,paperEntries,paperSheets,assessmentRows
 })`);
 const extra={
  2:[['再核对一下，您的性别、民族？','男，汉族。'],['您在哪儿出生，现在住哪里？','出生在天津市，现在住北京市。'],
   ['您现在从事什么工作？','退休工人。'],['您的婚姻状况？','已婚。'],['您的文化程度？','初中毕业。'],
   ['有事联系谁，和您什么关系？','联系我老伴王芳。'],['病史是由您本人提供的吗？','是我自己说的。']],
  8:[['那跟平时比，痰量有没有变化？','比以前多了，差不多是平常的两倍。'],['这些痰好咳出来吗？','不好咳，得使劲咳好几下才能出来。']],
  15:[['长效吸入药您一天用几次？','一天两次，早晚各一次。']],
  17:[['大概每天吸氧几个小时，能估算一下吗？','差不多每天八个小时。']],
  28:[['吸入药具体哪一步用起来困难？','按下去的时候，我总是没法同时吸气。']]
 };
 const patient=([q,a])=>({q,a,role:'患者'});
 const full=base.flatMap(t=>[t,...(extra[t.id]||[]).map(patient)]);
 const check=(ts,manual={})=>analyze(plan,{id:'u-case',raw:toText(ts),complete:true,manual});
 const row=(out,id)=>out.rows.find(r=>r.id===id);
 const tally=out=>{const c=counts(out.rows);return [c.ok,c.partial,c.review,c.document,eligible(out.rows).length]};
 // v3.9.2 supplies the six remaining demographic items by default. Replaying
 // an existing plan must keep its previous denominator and registration list.
 const registered=check(base);
 assert.deepEqual(tally(registered),[12,3,2,14,17]);
 assert(!eligible(registered.rows).some(r=>r.code.startsWith('A03.')));
 delete plan.registration;
 const original=check(base),out=check(full);
 assert.equal(out.turns.length,42);
 assert.deepEqual(tally(original),[12,3,8,8,23]);
 assert.deepEqual(tally(out),[26,0,0,5,26]);
 const followups=[16,17,25,28,40];
 const short=check(full.filter((_,i)=>!followups.includes(i+1)));
 assert.deepEqual(tally(short),[21,3,2,5,26]);
 const vague=check(full.map((t,i)=>followups.includes(i+1)?{...t,a:'不知道。'}:t));
 assert.deepEqual(tally(vague),[21,5,0,5,26]);
 const polite=check([...base,patient(['还有补充吗？','谢谢。'])]);
 assert.deepEqual(tally(polite),tally(original));
 for(const [key,i] of Object.entries({amount:16,ease:17,freq:25,hours:28,tech:40})){
  assert.deepEqual([...row(out,key).evidence],[i]);
  assert(!assessmentRows(short).some(r=>r.id===key));
  assert(!assessmentRows(vague).some(r=>r.id===key));
 }
 const invalid=check(full,{amount:{status:'ok',turn:15}});
 assert(!row(invalid,'amount').reviewed);
 assert.deepEqual([...row(invalid,'amount').evidence],[16]);
 assert.equal(row(check(base,{amount:{status:'ok',turn:8}}),'amount').status,'partial');
 const {fullPlan,decodePlan,initSession,makeWork}=run('({fullPlan,decodePlan,initSession,makeWork})');
 const w=makeWork(plan);
 w.sessions.push(initSession('u-previous','旧版核对',toText(full)));
 w.sid=w.sessions[0].id;
 const old=fullPlan(w);
 old.versions.rules='copd-20261226';old.versions.app='2.10.1';
 const restored=decodePlan(JSON.parse(JSON.stringify(old)));
 assert.equal(restored.sessions[0].raw,toText(full));
 assert.deepEqual(tally(analyze(restored.p,restored.sessions[0])),tally(out));
 const paper=paperSheets(out),fields=paperEntries(out);
 for(const value of ['周建华','72岁','天津市','北京市','老伴王芳','痰量约为平时的2倍','气促加重','自述青霉素过敏','出现红疹','裤腰较上月变松','慢阻肺','平时为白痰','每日两次','排痰困难','每日吸氧约八小时','近1周漏用2次','夜间睡眠时吸氧','睡眠欠佳','配偶平时可照护'])assert(paper.includes(value),value);
 assert.equal((paper.match(/data-field="/g)||[]).length,53);
 for(const field of [8,41,42,43,44,48,51,52,55])assert(!fields.fields.has(field));
 for(const mark of ['13-1','15-1','20-1','20-2','26-1','26-2','26-3','26-4','28-2','30-2'])assert(fields.marks.has(mark),mark);
 assert(!fields.marks.has('13-0')&&!fields.marks.has('13-2'));
 assert(!paperSheets(out,new Set()).includes('青霉素'));
 assert(!paperSheets(original).includes('已婚'));
 for(const a of [check(full.map(t=>({...t,role:'家属'}))),check(full.map(t=>({...t,a:'不知道。'})))]){
  assert.equal(counts(a.rows).ok,0);assert.equal(assessmentRows(a).length,0)
 }
 const absent=check([['有痰吗？','有痰。'],['痰是黄色的，咳不出来吗？','我不清楚。'],['有药物过敏吗？','我父亲对青霉素过敏。'],
  ['您住哪里？','我在天津市出生。'],['您在哪儿出生？','现在住北京市。'],['什么民族？','我爸是回族。'],
  ['在家吸氧吗？','我没有在家吸氧。'],['医院每天吸氧多久？','医生让每天吸氧八小时。'],['能自己吃饭吗？','我不能自己吃饭。']].map(patient));
 const sparse=paperSheets(absent);
 assert(sparse.includes(plan.entries['A02.05'].value));
 assert(sparse.includes('家中未使用氧疗'));
 for(const f of ['name','age','A01.04','A01.05'])assert.equal(paperEntries(absent).identity.get(f),plan.entries[f].value);
 for(const v of ['黄痰','青霉素','八小时','可自行进食','已选排痰困难'])assert(!sparse.includes(v),v);
 assert(!paperSheets(check([patient(['衣服有变松吗？','裤腰没有变松。'])])).includes('自述裤腰'));
 const topic=check([['您用什么吸入药？','长效吸入药。'],['血压一天量几次？','一天两次。'],['在家用氧气吗？','用，家里有台制氧机。'],['晚上睡得好吗？','能睡八个小时。']].map(patient));
 assert.notEqual(row(topic,'freq').status,'ok');assert.notEqual(row(topic,'hours').status,'ok');
 const conflict=check([['您有痰吗？','有黄痰。'],['现在有痰吗？','没有痰。']].map(patient));
 assert.notEqual(row(conflict,'color').status,'ok');assert(!paperSheets(conflict).includes('现为黄痰'));
 console.log('COPD verified: 30 and 42 turns, 26 verified items plus 5 document fields, missing and unclear replies, speaker, contradiction, source and checkbox checks.');
};
