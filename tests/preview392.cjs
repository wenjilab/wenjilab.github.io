// Run with a built offline.html. No network, student data or session writeback.
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts());
const {S,startPlan,authoredText,authoredRecord,paperSheets,analyze,givenFields,profileFields,currentHx,esc,seedProfile,matchChart}=
 run('({S,startPlan,authoredText,authoredRecord,paperSheets,analyze,givenFields,profileFields,currentHx,esc,seedProfile,matchChart})');
let count=0;
for(const d of S.templates.values()){
 for(const chief of d.chiefs){
  const q=startPlan(d,chief).p,before=JSON.stringify(q),text=authoredText(q),preview=authoredRecord(q),hx=currentHx(q);
  assert(preview.includes('id="authoredRecord"'));
  assert.doesNotMatch(text,/【练习提示】|AISP|评分点|角色扮演|分项披露规则|最低信息要求|undefined|NaN/);
  assert.equal(JSON.stringify(q),before,'render changed plan '+q.title);
  if(!d.profile)continue;
  for(const item of S.active(q).filter(c=>c.exam&&S.ready(c))){
   const value=Object.hasOwn(profileFields,item.code)||item.note===item.name+'：'+item.value?item.value:item.note||item.value;
   assert(text.includes(value)&&preview.includes(esc(value)),d.id+' missing '+item.id);
  }
  if(hx){
   for(const k of ['priority','check','url','publicNote'])if(hx[k])assert(!text.includes(hx[k]),d.id+' teacher data leaked '+k);
   assert(text.includes('T '+Number(hx.vitals[0]).toFixed(1)+' ℃')&&text.includes('SpO₂ '+hx.vitals[4]+'%'),d.id+' hidden confirmed vitals');
  }
  if(chief===d.chiefs[0]){
   const actual=paperSheets(analyze(q,{raw:'护士：您好！\n患者：您好！',complete:true,manual:{}}));
   for(const val of Object.values(givenFields(q)))assert(actual.includes(esc(val)),d.id+' registration absent in assessment');
   if(hx)assert(!actual.includes(hx.onset)&&!actual.includes(hx.exam),'authored background used as transcript evidence');
  }
  count++
 }
}
const copd=startPlan(S.templates.get('copd')).p;
S.setExam(copd,'chief',true);
S.setExam(copd,'color',false);
assert.doesNotMatch(authoredText(copd),/痰都变黄|黄痰|痰是黄色/);
S.setOpen(copd,'lung',false);
assert.doesNotMatch(authoredText(copd),/哮鸣音/);
S.write(copd,'name',{value:'教师改名<&>',note:'过时的姓名'});
assert(authoredRecord(copd).includes('教师改名&lt;&amp;&gt;'));
assert(!authoredText(copd).includes('过时的姓名'));
S.setExam(copd,'name',false);
assert(!authoredText(copd).includes('教师改名'));
copd.hxEdit={vitals:[37.3,87,19,'123/81',94,'室内空气'],onset:'修订病程',exam:'修订检查',priority:'不应进入病历',publicNote:'屏蔽教师提示'};
assert.match(authoredText(copd),/37\.3.*87.*19.*123\/81/);
assert.match(authoredText(copd),/94%（室内空气）/);
for(const text of ['修订病程','修订检查'])assert(authoredText(copd).includes(text));
assert.doesNotMatch(authoredText(copd),/不应进入病历|屏蔽教师提示|132\/78/);
const updateHistory=run('updateHistory');
const asthma=startPlan(S.templates.get('asthma')).p;
updateHistory(asthma,{vitals:[37.4,83,19,'114/78',96,'复测条件']});
assert.match(authoredText(asthma),/SpO₂ 96%（复测条件）/);
assert.doesNotMatch(authoredText(asthma),/94%|118\/72/);
S.setExam(asthma,'P02.03',false);
assert.doesNotMatch(authoredText(asthma),/SpO₂|复测条件/);
const fever=startPlan(S.templates.get('influenza')).p;
S.setExam(fever,'P02.01',false);
assert.doesNotMatch(authoredText(fever),/T 0\.0|P  次|NaN|undefined/);
const blank=S.create('custom');
assert.equal(authoredText(blank),'');
seedProfile(blank);
assert(authoredText(blank).includes(blank.entries['A02.05'].value));
const chart=S.create('custom');chart.importedChart=true;
for(const m of matchChart('家属代述：女，76岁。主诉：咳嗽3天。过敏史：青霉素过敏。查体：血压125/76 mmHg。')){
 if(m.selected)S.write(chart,m.code,{source:m.source,value:m.quote,mode:m.source==='patient'?'direct':m.source,exam:true})
}
assert.match(authoredText(chart),/76岁/);
assert.match(authoredText(chart),/青霉素过敏/);
assert.doesNotMatch(authoredText(chart),/WJ-|教学病区|SpO₂/);
S.write(chart,'B01.01',{source:'patient',value:'主诉文字',cue:'内部提示',when:'触发条件',minimum:'评分依据',mode:'direct',exam:true});
S.write(chart,'H01.01',{value:'未选背景',mode:'direct',exam:false});
S.write(chart,'H01.02',{value:'关闭事项',mode:'closed',exam:true});
assert.match(authoredText(chart),/主诉文字/);
assert.doesNotMatch(authoredText(chart),/内部提示|触发条件|评分依据|未选背景|关闭事项/);
console.log('Verified authored preview, copy text and separate assessment registration for '+count+' preset openings, plus custom and imported charts.');
