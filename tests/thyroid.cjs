// Local transcript import through the shipping parser and assessment generator.
// Cases are synthetic; no calls, no credentials and no live patient identifiers.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(require('node:path').join(__dirname,'../offline.html')));
const {S,startPlan,analyze,clinicalBank,assessmentRows,paperSheets,Transcript}=run('({S,startPlan,analyze,clinicalBank,assessmentRows,paperSheets,Transcript})');
const preset=require('../cases/family-care-20261226.bundle.json').find(x=>x.id==='papillary-thyroid-cancer');
S.templates.set(preset.id,preset);
assert.deepEqual(Object.keys(clinicalBank(preset)).sort(),preset.items.filter(x=>x[4]==='patient').map(x=>x[0]).sort());
const w=startPlan(preset),p=w.p;
S.setExam(p,'B01.01',true);
const row=(out,id)=>out.rows.find(x=>x.id===id);
const print=(out,id)=>assessmentRows(out).find(x=>x.id===id);
const talk=(pairs,options={},custom=w.custom)=>analyze(p,{id:'u-thy',complete:true,manual:{},raw:pairs.map(([q,a,role='AISP'])=>'实习护士：'+q+'\n'+role+'：'+a).join('\n'),...options},custom);
const demo=[
 ['早上好，方便和我聊聊吗？','好的。我特别怕术后声音会变。'],
 ['这次是什么情况让您来住院的？','上个月摸到一个小疙瘩，医生说需要手术。'],
 ['第一次注意到这个包是在做什么？','洗脸时无意摸着的。'],
 ['那个包在什么位置？','脖子正面。'],
 ['我不知道怎么接着问，有提示吗？','我指给您看吧。\n【练习提示】可以问：“手术后最担心的是什么？”'],
 ['偏哪边呢？','喉结稍微偏左边一点。'],
 ['摸上去软的还是硬的，摁下去痛吗？','摸起来是软的，不疼。'],
 ['您之前在脖子上做过手术吗？','没有。'],
 ['近来嗓子发哑吗？','我不清楚。'],
 ['吃饭的时候会噎吗？','吃饭挺顺利。'],
 ['您平躺着憋气吗？','平躺没事。'],
 ['上楼时呢？','走几步就喘。']
];
const out=talk(demo);
assert.equal(out.turns.length,12);
assert(!JSON.stringify(out.turns).includes('练习提示'));
for(const k of ['B01.01','B02.02','B03.01','B03.02','C02.01','E01.03','H01.02']){
 const r=row(out,k);assert.equal(r.status,'ok',k);assert(print(out,k),k);
}
assert.equal(row(out,'E01.03').ask,'volunteer');
assert.deepEqual([...row(out,'E01.03').askedTurns],[]);
assert.equal(row(out,'B04.03').information,'unknown');
assert(!print(out,'B04.03'));
assert.equal(row(out,'F04.01').status,'partial');
assert.equal(row(out,'P10.01').status,'document');
assert.deepEqual([...row(out,'B03.01').evidence],[4,6]);
assert.deepEqual([...row(out,'H01.02').evidence],[11,12]);
const paper=paperSheets(out);
assert(paper.includes('偏左边')&&paper.includes('走几步就喘')&&!/Bethesda|偏右|会变哑|练习提示|喝水都顺/.test(paper));
// Do not infer that unasked questions or document facts were obtained.
const limited=talk([demo[1],demo[3],demo[4],['要做手术，最担心什么？','我怕手术以后说话声音变哑。']]);
assert.equal(row(limited,'B03.01').status,'partial');
assert.equal(row(limited,'B04.03').ask,'none');
assert.equal(row(limited,'C02.01').information,'absent');
for(const k of ['B04.03','B02.02','B03.02','C02.01','H01.02','P10.01'])assert(!print(limited,k),k);
assert.equal(row(talk([demo[1]],{complete:false}),'C02.01').status,'skip');
for(const pairs of [
 [['位置在哪边？','在脖子偏左。'],['那个包的位置到底在哪？','在脖子前面偏右。']],
 [['肿块位置在哪儿？','我父亲的在脖子正面偏右。']],
 [['包块在哪儿？','脖子前面偏右。','家属']],
 [['包块在哪儿？','今天想回家。']]
])assert(!print(talk(pairs),'B03.01'));
assert(!print(talk([['您这次为什么来医院？','我打算上午逛超市。']]),'B01.01'));
assert(!print(talk([demo[6]],{}, {'B03.02':{name:'变更后要求'}}),'B03.02'));
// A stale model cannot replace available local answers with neutral review rows.
const stale=talk(demo,{hybrid:{schema:'wenji-ai/1',bind:'old'}});
assert(!stale.hybrid&&stale.warnings.some(m=>/本机/.test(m)));
assert.equal(print(stale,'B03.02').value,demo[6][1]);
assert(!print(talk(demo,{manual:{'B03.02':{status:'review',turn:7}}}),'B03.02'));
const report=Transcript.parseText('护生：您好吗？\n患者：还好。\n护生：请调阅甲状腺细针穿刺报告。\nAISP：\n【辅助检查结果｜上周｜甲状腺穿刺细胞学】模拟报告');
assert.equal(report.objective[0].row,48);
assert.equal(report.turns.length,1);
assert.equal(Transcript.parseText('护生：您好吗？\n患者：还好。\n护生：您带了穿刺报告吗？\n【辅助检查结果｜上周｜甲状腺穿刺细胞学】模拟报告').objective,undefined);
console.log('PASS thyroid local interview: chief complaint, 8 oral fields, ambiguity, volunteer, follow-up, negative, omitted, untrusted packet and paper.');
