// No browser, build, credentials or network required.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const check=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../work/ai_evidence.js'),'utf8')+'\ncheckOralEvidence');
const t=(id,q,a,role='患者')=>({id,q,a,role});
const main=t(11,'这次最难受的是什么？从什么时候开始的？','这三天喘得比平常厉害，咳嗽也重了，咳出来的痰都变黄了。');
const old=t(14,'原来的痰是什么颜色？','平时是白的，这几天又黏又稠。');
const verify=t(41,'我核对一下，您这三天气喘、咳嗽加重，痰从白变黄，走到卫生间就要休息，青霉素会让您起疹子。对吗？','对，就是这样。');
const turns=[main,old,t(15,'这几天一天能咳多少痰？','这个我没量过，说不出多少。'),verify];
let tested=0;
function run(id,input={},ts=turns,c={}){
 const m={id,state:'ok',subject:'self',ask:'direct',q:[14],a:[14],quote:old.a,value:'目前黄，既往白',why:'模型原判',...input};
 const item={id,source:'patient',name:{texture:'痰液性状',color:'当前痰色',sput:'有无咳痰'}[id],...c};
 const snapshot=JSON.stringify([item,m,ts]);
 const r=check(item,m,ts);
 assert.notEqual(r,m);assert.equal(snapshot,JSON.stringify([item,m,ts]));
 assert.equal(r.quote,m.quote);assert.deepEqual([...r.a],m.a);assert.equal(r.why,m.why);
 if(r.audit){assert.deepEqual([...r.rawQ],m.q);assert.equal(r.rawAsk,m.ask);assert.equal(r.rawValue,m.value);assert.equal(r.rawState,m.state)}
 tested++;return r;
}
function expect(r,ask,q,state='ok'){
 assert.equal(r.ask,ask);assert.deepEqual([...r.q],q);assert.equal(r.state,state);
}
const wrong=run('color');
expect(wrong,'follow',[41],'conflict');assert.equal(wrong.value,'');assert.match(wrong.audit,/既往痰色/);
const correct={a:[11,14],q:[11,14],quote:'咳出来的痰都变黄了',value:'目前黄色，平时白色'};
const r=run('color',correct);
expect(r,'follow',[41]);assert.match(r.audit,/41/);assert.equal(r.value,correct.value);
expect(run('color',correct,[main,old]),'volunteer',[]);
expect(run('texture',{value:'黏稠'}),'volunteer',[]);
expect(run('sput',{q:[11],a:[11],quote:'咳出来的痰都变黄了',value:'有痰'}),'volunteer',[]);
for(const id of ['texture','color']){
 const both=t(3,'又黄又稠吗？','痰是黄的，也挺黏稠。');
 expect(run(id,{q:[3],a:[3],quote:both.a,value:id==='texture'?'黏稠':'黄色'},[both]),'direct',[3]);
}
const same=t(14,'以前的痰和现在的痰分别是什么颜色？','以前白色，现在黄色。');
expect(run('color',{quote:same.a},[same]),'direct',[14]);
const clear=t(14,'您目前的痰是什么颜色？','这两天吐出来的都是黄的。');
expect(run('color',{quote:clear.a},[clear]),'direct',[14]);
const inhale=t(14,'您咳嗽时有没有痰？','有痰。');
expect(run('sput',{quote:inhale.a,value:'有痰'},[inhale]),'direct',[14]);
const later=t(29,'您现在的痰黏不黏？','很黏。');
expect(run('texture',{value:'黏稠'},[old,later]),'follow',[29]);
expect(run('color',correct,[main,old,{...verify,role:'家属'}]),'volunteer',[]);
expect(run('color',correct,[main,old,t(20,'小便是黄色的吗？','是的。')]),'volunteer',[]);
const drug=t(7,'您在家用什么药？','每天用一支长效的吸入药，药盒没带，名字我记不住。');
const dose=t(8,'一天用几次？','一天两次，早晚各一次。');
const mDrug={state:'partial',q:[7],a:[7],quote:drug.a,value:'长效吸入药',why:'未说清商品名'};
const mFreq={q:[7],a:[7],quote:drug.a,value:'每日一次'};
const drugItem={name:'吸入药及装置',minimum:'药物或装置、实际使用频次分别记录；取决于病例允许的资料来源。'},freqItem={name:'日常吸入频次'};
const d=run('drug',mDrug,[drug,dose],drugItem);
expect(d,'direct',[7]);assert.equal(d.rawState,'partial');assert.equal(d.value,mDrug.value);
expect(run('drug',mDrug,[drug,dose],{...drugItem,minimum:'要求通用名'}),'direct',[7],'partial');
expect(run('drug',mDrug,[drug,dose],{...drugItem,minimum:'本项目按临床专项要求核对'}),'direct',[7],'partial');
expect(run('drug',{...mDrug,quote:'药盒没带，名字我记不住。'},[drug],drugItem),'direct',[7],'partial');
expect(run('drug',{...mDrug,why:'用法和剂量不确定'},[drug],drugItem),'direct',[7],'partial');
const f=run('freq',mFreq,[drug,dose],freqItem);
expect(f,'direct',[7],'conflict');assert.equal(f.value,'');assert.match(f.audit,/包装数量/);
expect(run('freq',{...mFreq,state:'partial'},[drug,dose],freqItem),'direct',[7],'conflict');
const lapse=t(9,'能按时使用吗？','最近一周忘了两回。');
const together=t(7,drug.q,'每天用一支，最近一周忘了两回。');
for(const value of ['每日1次(偶有漏服)','每日一次，近期有漏服']){
 const partial={...mFreq,state:'partial',value};
 expect(run('freq',{...partial,quote:'一支',a:[7,9]},[drug,lapse],freqItem),'direct',[7],'conflict');
 expect(run('freq',{...partial,quote:lapse.a,a:[7,9]},[drug,lapse],freqItem),'direct',[7],'conflict');
 expect(run('freq',{...partial,quote:together.a},[together],freqItem),'direct',[7],'conflict');
}
expect(run('freq',{...mFreq,state:'partial',quote:together.a,value:'一周忘了两次，未明确日常频次'},[together],freqItem),'direct',[7],'partial');
expect(run('freq',{...mFreq,quote:dose.a,q:[8],a:[8],value:'每日两次'},[drug,dose],freqItem),'direct',[8]);
for(const x of [run('color',{state:'absent'}),run('color',{subject:'other'}),run('color',{},turns,{source:'family'}),run('color',{},turns,{name:'尿液颜色'}),run('other')]){
 assert.equal(x.audit,undefined);assert.deepEqual([...x.q],[14])
}
console.log('Verified '+tested+' oral evidence attribution cases.');
