const assert = require('node:assert/strict');
const path = require('node:path');
const {makeHarness, readScripts} = require('./smoke.cjs');

const {run} = makeHarness();
run(readScripts(path.join(__dirname, '../offline.html')));
const {S, startPlan, fullPlan, decodePlan, seedProfile} = run('({S,startPlan,fullPlan,decodePlan,seedProfile})');
const cases = [...S.templates.values()].filter(d => d.profile);
const diagnoses = new Map();
const surnames = '赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏';
const required = ['A01.01','A01.02','A01.03','A01.04','A01.05',
                  'A03.01','A03.02','A03.03','A03.04','A03.05','A04.01'];

// Look up checklist codes, since COPD uses named IDs for some of the same fields.
function checkProfile(d, q, index) {
  const spec = d.profile, family = d.reporter === 'family';
  const active = S.active(q), general = new Map(active.filter(c => c.code.startsWith('A')).map(c => [c.code,c]));
  const value = code => general.get(code).value, recommended = new Set(S.recommended(q));
  if (!family && !d.config) assert.ok(!general.get('A04.02')?.exam, d.id+' no proxy required');
  for (const code of family ? [...required,'A04.02'] : required) {
    const c = general.get(code);
    assert.ok(c?.value.trim(), d.id+' missing '+code);
    if (!d.config) {
      assert.equal(c.exam, true, d.id+' did not select '+code);
      assert.ok(recommended.has(c.id), d.id+' missing recommendation '+code);
    }
    assert.notEqual(c.mode, 'opening', d.id+' opens with '+code);
    assert.equal(c.source, family ? 'family' : 'patient', d.id+' source '+code);
  }
  const name = value('A01.01'), sex = value('A01.02'), age = value('A01.03');
  assert.ok(surnames.includes(name[0]) && /^\p{Script=Han}{2,4}$/u.test(name), d.id+' invalid name '+name);
  assert.match(sex, /^(男|女)$/, d.id);
  if (spec.sex !== '不限') assert.equal(sex, spec.sex, d.id);
  const parsed = age.match(/^(\d+)(岁|个月|天)$/);
  assert.ok(parsed && +parsed[1]>=spec.min && +parsed[1]<=spec.max, d.id+' age '+age);
  assert.equal(parsed[2], spec.unit==='月' ? '个月' : spec.unit, d.id);
  if (d.dept==='职业病科') assert.ok(spec.job?.trim(), d.id+' needs an occupation');
  if (spec.job) assert.equal(value('A03.01'), spec.job, d.id);

  const opening = S.opening(q), prompt = S.patient(q);
  const speech=prompt.split('六、体格检查与客观资料')[0],objective=prompt.split('六、体格检查与客观资料')[1]?.split('七、情绪')[0];
  const summary=run('candidateSummary')(q),h=run('currentHx')(q);
  const reg=run('givenFields')(q);
  assert(h?.vitals&&h.exam.split('；').length>=3,d.id+' missing clinical details');
  for(const code of ['A02.02','A02.03','A02.05','A01.01']){
    const field=general.get(code);assert(field?.exam&&field.value&&reg[code]===field.value&&summary.includes(field.value),d.id+' registration '+code)
  }
  assert(objective.includes(run('hxString')(h.vitals))&&objective.includes(run('oxygenString')(h.vitals)));
  for(const key of ['onset','impact','history','concern','observe','priority','check']){
    assert(prompt.includes(h[key].replace(/；\s*2[.、]/g,'\n2.')),d.id+' '+key);
    assert(!summary.includes(h[key]),d.id+' summary exposes '+key)
  }
  for(const part of h.exam.split('；'))assert(objective.includes(part)&&!summary.includes(part),d.id+' examination');
  const out=run('analyze')(q,{raw:'护生：您来这里是因为什么？\n'+(family?'家属':'患者')+'：今天不太舒服。',complete:true});
  const paper=run('paperSheets')(out);
  for(const value of Object.values(reg))assert(paper.includes(value),d.id+' header '+value);
  for(const line of [h.onset,h.observe,h.priority,...h.exam.split('；')])assert(!paper.includes(line),d.id+' hidden data in report');
  const titles=run('hxSections');for(const title of titles)assert(prompt.includes('、'+title),d.id+' missing section '+title);
  // A student's first cue is the approved short complaint. A comma can
  // separate a time phrase from the symptom, so never truncate blindly.
  const first=S.state(q,S.chiefId(q)),full=run('teachingOpening')(d,d.chiefs[index]).trim();
  const trimSentence=t=>t.trim().replace(/[。！？!?…]$/,'');
  assert.equal(q.teaching.mode,'exam',d.id+' default mode');
  assert.equal(q.teaching.level,'standard',d.id+' default difficulty');
  assert.equal(trimSentence(first.value),trimSentence(full),d.id+' changed template complaint');
  assert.equal(trimSentence(opening),trimSentence(S.firstLine(q,first)),d.id+' unexpected opening');
  assert.ok(trimSentence(opening)&&full.startsWith(trimSentence(opening)),d.id+' invented opening');
  if(d.id==='copd'){
    assert(!prompt.includes(full),'never quote combined COPD complaint in the patient role');
    for(const id of ['color','sput','exert','breath'])assert(prompt.includes(S.state(q,id).value),'missing independent fact '+id);
  }else assert.ok(prompt.includes(full),d.id+' missing full complaint on specific inquiry');
  assert.equal(S.deliveryItems(q).filter(c=>c.mode==='opening').length,1,d.id+' extra opening');
  assert.ok(prompt.includes('考试全程不引导')&&!prompt.includes('【练习提示】'),d.id+' coaching in exam');
  if(d.id==='copd')assert.doesNotMatch(opening,/黄/,d.id+' sputum colour before inquiry');
  assert.ok(!opening.includes(name) && !opening.includes(value('A03.04')), d.id+' personal information in opening');
  assert.ok(prompt.includes('「'+opening+'」'), d.id+' incorrect prompt opening');
  assert.equal(S.speaker(q), family ? 'family' : 'patient', d.id);
  if (family) assert.match(prompt, /家长|照护者|家属/, d.id);
  for (const [code,,stage,fact,source] of d.items) {
    if (stage==='资料' || source==='document') {
      assert.ok(!speech.includes(fact.trim())&&!summary.includes(fact.trim()), d.id+' clinical record in speech '+code);
      if (d.kind==='custom') assert.equal(S.state(q, code).source, 'document', d.id+' '+code);
    }
  }
  for (const c of active) {
    if (c.source==='document') {
      assert.equal(c.mode, 'document', d.id+' '+c.code);
      assert.ok(!prompt.includes(S.keyText(c)+'｜'), d.id+' document in disclosure rules '+c.code);
      if (c.value && c.item.stage==='资料') assert.ok(objective.includes(c.value)&&!speech.includes(c.value)&&!summary.includes(c.value), d.id+' document in speech '+c.code);
    } else if (family) {
      assert.equal(c.source, 'family', d.id+' child speaks for '+c.code);
      if (S.ready(c)) assert.ok(prompt.includes(c.value), d.id+' missing family response '+c.code);
    }
  }
  return prompt;
}

assert.ok(cases.length, 'Build the offline catalog with profile templates before testing');
for (const d of cases) {
  if (!diagnoses.has(d.dept)) diagnoses.set(d.dept, new Set());
  diagnoses.get(d.dept).add(d.dx.trim());
  assert.ok(d.basis.trim() && d.refs.length, d.id+' missing sources');
  for (const [publisher,title,url] of d.refs) {
    assert.ok(publisher.trim() && title.trim() && new URL(url).protocol==='https:', d.id+' incomplete citation');
  }
  assert.ok(d.items.length, d.id+' missing clinical facts');
  for (const [code,label,stage,fact] of d.items) {
    assert.ok(label.trim() && stage.trim() && fact.trim(), d.id+' blank item '+code);
  }
  if (['儿科','新生儿科'].includes(d.dept)) assert.equal(d.reporter, 'family', d.id);
  const w = startPlan(d);
  const original = checkProfile(d, w.p, 0);
  assert.equal(S.metrics(w.p).missing,0,d.id+' has blank active items');
  for (const [index, chief] of d.chiefs.entries()) {
    const q = S.createFromTemplate(d.id, chief);
    checkProfile(d, q, index);
  }
  // Exercise both personal configuration and full local backup JSON round trips.
  for (const payload of [w.p, fullPlan(w)]) {
    const restored = decodePlan(JSON.parse(JSON.stringify(payload))).p;
    assert.equal(restored.id, w.p.id, d.id);
    assert.deepEqual(restored.entries, w.p.entries, d.id+' changed saved fields');
    assert.equal(S.patient(restored), original, d.id+' changed after reopening');
  }
}
for (const [dept, dx] of diagnoses) assert.ok(dx.size>=4, dept+' has only '+dx.size+' distinct diagnoses');
console.log('Verified patient profiles, disclosure and local round trips for', cases.length, 'cases in', diagnoses.size, 'departments.');

// Shared case files should carry generation rules but no assigned identity.
const {makeTeachingCase,profileItems}=run('({makeTeachingCase,profileItems})');
for(const id of ['copd','neonatal-jaundice','type2-diabetes']){
 const d=S.templates.get(id);
 if(!d?.profile)continue;
 const w=startPlan(d), q=w.p;
 const nameId=profileItems(q).find(c=>c.code==='A01.01').id;
 S.setExam(q,nameId,false);
 seedProfile(q);
 assert.equal(S.state(q,nameId).exam,false,id+' profile regeneration reset a manual selection');
 assert.equal(S.state(decodePlan(JSON.parse(JSON.stringify(fullPlan(w)))).p,nameId).exam,false);
 const form={mode:'new',id:'test-copy',dept:d.dept,dx:d.dx,chief:q.chief,version:'1.0.0'};
 const file=makeTeachingCase(q,{},form);
 assert.deepEqual(file.profile,d.profile);
 for(const item of profileItems(q)){
  const row=file.config.entries[item.id];
  if(row)assert.ok(!row.value&&!row.note);
 }
 const reopened=S.createFromTemplate(file.id,q.chief,file);
 assert.ok(S.active(reopened).some(c=>c.code==='A01.01'&&c.value));
 assert.equal(S.state(reopened,nameId).exam,false,id+' ignored an explicitly configured template');
}
