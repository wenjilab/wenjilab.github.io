// Offline checks use invented utterances only. Do not depend on prior test patients.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'../work',name+'.js'),'utf8');
const {checkOralEvidence:check,oralClaimAllowed:allowed}=vm.runInNewContext(
 source('engine').split('const Transcript =')[0]+source('ai_evidence').split('const oralCriteria =')[0]+
 '\n({checkOralEvidence,oralClaimAllowed})'
);
const c=(name,minimum='')=>({id:'unseen',source:'patient',name,minimum});
function inspect(criterion,pairs,override={},legacy=false){
 const turns=pairs.map(([q,a],i)=>({q,a,id:i+1,role:'患者'}));
 const ids=turns.map(t=>t.id);
 const m={id:criterion.id,state:'partial',subject:'self',ask:'direct',q:ids,a:ids,
  quote:turns[0].a,value:turns[0].a,why:'',...override};
 const before=JSON.stringify({turns,m,criterion});
 const row=check(criterion,m,turns,legacy);
 assert.equal(before,JSON.stringify({turns,m,criterion}));
 return row
}
const years=c('吸烟年限');
const amount=[['您每天要抽几支烟？','我平时半包。']];
const rejected=inspect(years,amount);
assert.equal(rejected.state,'absent');
assert.equal(rejected.value,'');
assert.equal(rejected.quote,'');
assert.equal(rejected.rawQuote,amount[0][1]);
assert.equal(rejected.adjustAttribution,true);
assert.equal(inspect(years,amount,{},true).state,'partial');
assert.equal(inspect(c('每日吸烟量'),amount).state,'partial');
assert.equal(inspect(years,[['您抽多少年了？','只知道每天半包。']]).state,'partial');
assert.equal(inspect(years,[['一天几支烟？','从来没吸过。']]).state,'partial');
assert.equal(inspect(years,[['一天几支烟？','很早就开始了，一天半包。']]).state,'partial');
assert.equal(inspect(years,[...amount,['抽了多久啦？','九年了。']],{q:[1],a:[1]}).state,'partial');
const op=c('既往病史及经历','明确受伤部位、手术时间和方式');
const injury=[['那天什么时候摔的？','大概一周前，在家里跌了一跤。']];
assert.equal(inspect(op,injury).state,'absent');
assert.equal(inspect(c('起病经过'),injury).state,'partial');
assert.equal(inspect(op,[['哪儿受伤了？','我的脚，两天前摔的。']]).state,'partial');
assert.equal(inspect(op,[...injury,['以前手术过吗？','记不得了。']]).state,'partial');
assert.equal(inspect(op,[...injury,['先前动过刀吗？','没有。']]).state,'partial');
assert.equal(inspect(c('既往病史及经历','受伤时间、手术时间和方式'),injury).state,'partial');
const rest=c('夜间睡眠');
const intro=[['你好，我是门诊护士，您请坐。','夜里总醒，睡得浅。']];
const disclosure=inspect(rest,intro);
assert.equal(disclosure.ask,'volunteer');
assert.equal(disclosure.quote,intro[0][1]);
assert.equal(disclosure.a[0],1);
assert.equal(disclosure.q.length,0);
assert.equal(inspect(rest,intro,{},true).ask,'direct');
assert.equal(inspect(rest,[['您好，您最近睡得好吗？','老醒。']]).ask,'direct');
assert.equal(inspect(rest,[...intro,['一晚上会醒几次？','三次。']],{ask:'follow'}).ask,'follow');
assert.equal(inspect(c('活动耐力'),[['您哪里不舒服？','多走两步就喘不上气。']]).ask,'volunteer');
assert.equal(inspect(c('本次主诉'),[['您哪里不舒服？','多走两步就喘不上气。']]).ask,'direct');
assert.equal(inspect(rest,[['每天跑几趟厕所，晚上能睡好吗？','睡不好。']]).ask,'direct');
assert.equal(inspect(c('手术史'),[['以前做手术了吗？','没开过刀。']],{quote:'开过刀'}).state,'conflict');
assert.equal(inspect(rest,[['您好。','您可以这样问：您睡得好吗？']]).state,'conflict');
const family=c('家族疾病史'),knowledge=c('对并发症报告的了解');
const kin='我妹妹原来老是气短。';
const learning='我知道如果又发冷就该报告护士。';
assert.equal(allowed(family,{a:kin},kin),true);
assert.equal(allowed(family,{a:kin},kin,true),false);
assert.equal(allowed(family,{a:kin,role:'家属'},kin),false);
assert.equal(allowed(c('气短'),{a:kin},kin),false);
assert.equal(allowed(family,{a:'病友说'+kin},kin),false);
assert.equal(allowed(family,{a:kin},'我妈妈气短'),false);
const teach='我知道医生说如果发冷要赶快报告。';
assert.equal(allowed(knowledge,{a:teach},teach),true);
assert.equal(allowed(knowledge,{a:teach},teach,true),false);
assert.equal(allowed(c('异常体征'),{a:teach},teach),false);
assert.equal(allowed(knowledge,{a:kin+teach},teach),false);
assert.equal(allowed(knowledge,{a:learning},learning),true);
assert.equal(allowed(c('发冷'),{a:learning},'发冷'),false);
console.log('Evidence 3.9.5 checks passed');
