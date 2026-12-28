// Independent of the remote service. Exercise the real import, scoring and
// print paths with scripted Chinese utterances, not clinical accuracy data.
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts());
const {S,startPlan,analyze,assessmentRows,paperSheets}=run('({S,startPlan,analyze,assessmentRows,paperSheets})');
const cases=require('../cases/revisions-20261226.bundle.json');
for(const d of cases)if(['copd','heart-failure'].includes(d.id))S.templates.set(d.id,d);
let tested=0;
function check(id,...pairs){
 const raw=pairs.map(([q,a,role='患者'])=>'护生：'+q+'\n'+role+'：'+a).join('\n');
 const out=analyze(startPlan(S.templates.get(id)).p,{id:'u-rules',raw,manual:{},complete:true});
 assert.equal(out.turns.length,pairs.length,raw);
 tested++;
 return out;
}
const row=(o,key)=>o.rows.find(r=>r.id===key);
function hold(o,key,term){
 const r=row(o,key);
 assert.ok(['review','skip'].includes(r.status),key+' '+r.status+' '+term);
 assert.equal(r.value,'');
 assert.ok(!assessmentRows(o).some(x=>x.id===key),key);
 assert.ok(!paperSheets(o).includes(term),term);
}
function fact(o,key,turn,value){
 const r=row(o,key);
 assert.equal(r.status,'ok',key+' '+value);
 assert.deepEqual([...r.evidence],[turn]);
 assert.equal(r.value,value);
 assert.ok(assessmentRows(o).some(x=>x.id===key&&x.value===value),key);
 assert.ok(paperSheets(o).includes(value),value);
}
const sput=['您咳嗽时有痰吗？','有痰。'],color='您目前的痰是什么颜色？';
for(const a of ['隔壁床咳的是黄痰。','我没看，旁边那位病人咳的是黄痰。','邻床那位吐的是黄痰。','医生说如果有黄痰要报告。']){
 const unrelated=check('copd',[color,a]);
 hold(unrelated,'sput','有咳痰');
 hold(unrelated,'color','黄痰');
 const follow=check('copd',sput,[color,a]);
 fact(follow,'sput',1,'有咳痰');
 hold(follow,'color','黄痰');
}
for(const a of ['这两天吐出来的都是黄的。','我咳出来的是黄色的。','最近咯出来的全是黄的。','以前是白的，这两天吐出来的都是黄的。']){
 fact(check('copd',sput,[color,a]),'color',2,'现为黄痰');
}
fact(check('copd',sput,['那现在是什么颜色？','吐出来的都黄黄的。']),'color',2,'现为黄痰');
hold(check('copd',sput,['您小便正常吗？','小便正常。'],['那是什么颜色？','黄色的。']),'color','现为黄痰');
for(const a of ['以前咳的是黄痰。','这两天吐出来的不是黄的。','不知道。','目前纸巾是黄的。','只是担心会变黄。']){
 assert.ok(!paperSheets(check('copd',sput,[color,a])).includes('现为黄痰'),a);
}
hold(check('copd',sput,[color,'他吐出来的是黄痰。','家属']),'color','黄痰');
fact(check('copd',sput,['痰的质地怎样？','黏糊糊的。']),'texture',2,'痰液黏稠');
const oxygen=['您在家吸氧吗？','在家吸氧。'];
fact(check('copd',oxygen,['每天吸氧多久？','每天八个钟头。']),'hours',2,'自述每日吸氧约八小时');
hold(check('copd',oxygen,['每天吸氧多久？','我每天能睡八个钟头。']),'hours','每日吸氧约八小时');
const posture='晚上身子一放平会怎样？撑起身子来呢？',weight='这几天体重有什么变化？什么时候称的？';
for(const a of ['我爸躺平时憋气坐起来会好些。','我记不得了，我爸躺平时憋气，坐起来会好些。','隔壁床躺平时感觉憋，坐起来会好些。','我躺下看手机，坐起来看书。']){
 hold(check('heart-failure',[posture,a]),'H01.02',a.slice(0,-1));
}
for(const a of ['我没称医生说要是早晨称体重重了两公斤就要告诉他。','医生说，如果早晨体重重了两公斤就告诉他。','我不清楚，老伴说他每天早上称，三天重了两公斤。','最近一直没称体重。']){
 hold(check('heart-failure',[weight,a]),'B07.06',a.slice(0,-1));
}
const reply='躺平时感觉憋，坐起来会好些。',measured='连续三天晨起排尿后称体重，一共重了两公斤。';
const both=check('heart-failure',[posture,reply],[weight,measured]);
fact(both,'H01.02',1,reply);
fact(both,'B07.06',2,measured);
console.log('Local scoring and printing verified for '+tested+' scripted COPD and heart failure interviews.');
