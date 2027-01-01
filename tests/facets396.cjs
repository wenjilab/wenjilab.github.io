// Synthetic data only. Model explanations may trigger a review, never a fact.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(require('node:path').join(__dirname,'../offline.html')));
const {S,startPlan,WenjiAI:A}=run('({S,startPlan,WenjiAI})');
const split=t=>Array.from(A.facets(t));
assert.deepEqual(split('说明活动时长及活动频次'),['活动时长','活动频次']);
assert.deepEqual(split('分别核对部位、频率与持续时间'),['部位','频率','持续时间']);
for(const text of ['时间或次数','出门或在家','涉及范围','饮食与睡眠的关系','若有不适，部位及程度','运动和休息的先后顺序','是否及时反馈','饮水及其影响']){
 assert.deepEqual(split(text),[],text);
}
assert.deepEqual(Array.from(A.evidenceNotes({why:'位置@3/4，时间@4/8，程度@缺'})),[3,4,8]);
const item={id:'oral',name:'上次测量',source:'patient',minimum:'充分标准仅为：读数及单位。人群不限制。【分项核对】1）读数；2）单位。'};
const evidence={id:item.id,quote:'大约三十',value:'大约三十',subject:'self',state:'ok',ask:'direct',q:[1],a:[1],why:'数值@1'};
const turns=[{id:1,q:'大概多少？',a:'大约三十。',role:'患者'}];
const check=(c,m,t)=>A.verifyDimensions(c,m,t);
assert.equal(check(item,evidence,turns).state,'partial');
assert.equal(evidence.state,'ok');
const unit=[{...turns[0],q:'大概多少公斤？'}];
assert.equal(check(item,evidence,unit).state,'ok');
assert.equal(check(item,{...evidence,why:'数值@1，单位@缺'},unit).state,'partial');
assert.equal(check({...item,minimum:'请按教师要求核对。'},evidence,turns).state,'ok');
assert.equal(check(item,{...evidence,state:'partial'},unit).state,'partial');
const event={...item,name:'既往疾病',minimum:'充分标准仅为：既往确诊的疾病。'};
const now=[{...turns[0],q:'最近怎么了？',a:'最近开始没力气。'}];
const reported={...evidence,quote:now[0].a,why:'既往诊断未提',value:now[0].a,state:'partial'};
assert.equal(check(event,reported,now).state,'absent');
assert.equal(check(event,reported,[{...now[0],q:'曾经看病吗？'}]).state,'partial');
const social=check(event,{...reported,why:'当事人自己说出'},[{...now[0],q:'您好。'}]);
assert.equal(social.ask,'volunteer');
assert.equal(social.q.length,0);
let n=0,parts=0,maximum=0;
for(const d of S.templates.values()){
 const {p,custom}=startPlan(d),list=A.interviewRubric(p,custom);
 maximum=Math.max(maximum,Buffer.byteLength(JSON.stringify(list)));
 assert(list.filter(c=>c.minimum.includes('【各项共同取证要求】')).length<=1);
 for(const c of list){
  n++;const fields=A.partsFrom(c);
  assert(c.minimum.length<=2000);
  if(S.state(p,c.id).minimum)assert.equal(c.minimum,S.state(p,c.id).minimum);
  if(fields.length){parts++;assert(fields.length>=2&&fields.length<=6&&fields.every(Boolean));}
 }
}
assert(maximum<64000&&parts>0);
console.log('PASS: dimensions, references, source, time and threshold',S.templates.size,n,parts,maximum);
// Only a confirmed cross-pass citation can complete the reply list.
const j={...item,name:'出门前后的变化',minimum:'充分标准仅为：说清前后的变化。'};
const dialogue=[{id:1,role:'患者',q:'什么时候开始的？',a:'前天出门就有点晕。'},
 {id:2,role:'患者',q:'后来呢？',a:'回来以后就好了。'}];
const x={...evidence,q:[1,2],a:[1,2],quote:'前天出门就有点晕',value:'前天出门就有点晕',why:'时间@1，变化@2'};
const y={...x,q:[1],a:[1]};
assert.deepEqual(Array.from(A.reconcileRefs(j,x,y,dialogue).a),[1,2]);
assert.deepEqual(y.a,[1]);
assert.equal(A.reconcileRefs(j,y,y,dialogue),y);
assert.equal(A.reconcileRefs(j,x,y,[dialogue[0],{...dialogue[1],role:'家属'}]),y);
assert.equal(A.reconcileRefs(j,{...x,id:'other'},y,dialogue),y);
assert.equal(A.reconcileRefs(j,x,{...y,why:'另一次@9'},dialogue).a.length,1);
assert.match(A.detail({ai:{first:{...x,why:'<b>@8</b>'}}}),/\&lt;b\&gt;〔轮次未核实〕/);
// A temporal negative does not supply an unasked second negative.
const moments=[dialogue[0],{id:2,role:'患者',q:'上回是什么时候？',a:'两个钟头前，之后就没再有了。'}];
const denial={...x,why:'起病@1，发热否认@2'};
const narrowed=A.limitDenial(denial,moments);
assert.deepEqual(Array.from(narrowed.a),[1]);
assert.equal(narrowed.state,'partial');
assert.deepEqual(denial.a,[1,2]);
assert.equal(A.limitDenial({...denial,quote:moments[1].a},moments).state,'conflict');
assert.equal(A.limitDenial(denial,[moments[0],{...moments[1],q:'上回发热是什么时候？'}]),denial);
assert.equal(A.limitDenial({...denial,why:'时间@1/2'},moments).state,'ok');
// A chart entry mentioned in passing is not a reported fact.
const past={...j,minimum:'充分标准仅为：既往住院及时间。'};
const said=[{id:1,q:'老师说您有住院记录。最近散步怎么样？',a:'现在走得慢。',role:'患者'}];
const maybe={...evidence,quote:'现在走得慢',why:'仅确认有住院，时间缺',state:'partial'};
assert.equal(A.spokenScope(past,maybe,said).state,'absent');
assert.equal(A.spokenScope(past,maybe,[{...said[0],a:'对，上个月住院了，现在走得慢。'}]).state,'partial');
assert.equal(A.spokenScope(past,maybe,[{...said[0],q:'老师说您有住院记录。对吗？'}]).state,'partial');
const chat=[{...said[0],q:'您好，能听清我说话吗？'}];
assert.equal(A.spokenScope(j,maybe,chat).ask,'volunteer');
assert.equal(A.spokenScope({...j,name:'听力'},maybe,chat).ask,'direct');
