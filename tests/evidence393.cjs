// No network. Probe outputs are deliberately fabricated model mistakes, not
// measurements of DeepSeek. Exercise the shipped import, audit and paper paths.
'use strict';
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(process.argv[2]||require('node:path').join(__dirname,'../offline.html')));
const {startPlan,initSession,analyze,WenjiAI,assessmentRows,S}=
 run('({startPlan,initSession,analyze,WenjiAI,assessmentRows,S})');
const w=startPlan(S.templates.get('papillary-thyroid-cancer'));
const rubric=WenjiAI.rubric(w.p,w.custom);
const raw=[
 ['这次手术您最担心什么？','我最怕开完刀声音跟现在不一样，影响平时说话。'],
 ['脖子以前动过手术吗？','以前脖子上没开过刀。'],
 ['摸起来什么样，按着痛吗？','摸着挺硬，按着倒是不痛。'],
 ['我还是不知道怎么问。','可以这样问：“对照您的衣领，这个包具体在什么位置？”'],
 ['您现在说话的声音和以前一样吗？','我担心以后声音会变，但现在说话没变哑。'],
 ['在什么地方？','在衣领上面，靠右一些。'],
 ['怎么发现的？','两个月前洗脸时顺手摸到的。'],
 ['是说话费劲吗？','不是，我最怕手术以后声音变哑。']
].map(([q,a])=>'护生：'+q+'\n患者：'+a).join('\n');
function probe(id,n,quote,expected,more={}){
 const s=initSession('u-evidence-393','模拟校验',raw);
 s.complete=true;
 const items=rubric.map(c=>c.id===id?
   {id,subject:'self',ask:'direct',q:[n],a:[n],state:'ok',quote,value:'模型概括不得入病历',why:'测试',...more}:
   {id:c.id,subject:'unknown',ask:'none',q:[],a:[],state:'absent',quote:'',value:'',why:'模拟缺项'});
 const first={model:WenjiAI.defaultModel,version:'fixture',input:1,output:1,cost:0,items};
 s.hybrid={schema:'wenji-ai/1',bind:WenjiAI.bind(w.p,s,rubric),first,at:'2027-01-01'};
 const before=JSON.stringify(first);
 const out=analyze(w.p,s,w.custom);
 assert(out.hybrid);
 assert.equal(JSON.stringify(first),before);
 const row=out.rows.find(r=>r.id===id);
 assert.equal(row.status,expected,id+' '+quote);
 const entry=assessmentRows(out).find(r=>r.id===id);
 if(expected==='review'){
  assert(!entry);
  assert.equal(row.ai.first.state,'conflict');
  assert.equal(row.ai.first.rawState,more.state||'ok');
  assert.equal(out.hybrid.pending,1)
 }else{
  assert.equal(entry.value,quote);
  assert.equal(out.hybrid.pending,0)
 }
}
probe('B04.03',1,'我最怕开完刀声音跟现在不一样，影响平时说话。','review');
probe('B04.03',8,'声音变哑','review');
probe('B04.03',5,'变哑','review');
probe('B04.03',5,'但现在说话没变哑','ok');
probe('B04.03',5,'我担心以后声音会变，但现在说话没变哑。','ok');
probe('E01.03',1,'我最怕开完刀声音跟现在不一样，影响平时说话。','ok');
probe('C02.01',2,'开过刀','review');
probe('C02.01',2,'以前脖子上没开过刀','ok');
probe('B03.02',3,'痛','review',{state:'partial'});
probe('B03.02',3,'摸着挺硬，按着倒是不痛。','ok');
probe('B03.01',4,'对照您的衣领','review');
probe('B03.01',6,'在衣领上面，靠右一些。','ok');
probe('B02.02',7,'两个月前洗脸时顺手摸到的','ok');
console.log('PASS 13 simulated thyroid evidence checks for negation, temporal attribution, preview hints, patient statements and printable records');

const audit=run('checkOralEvidence');
const q0={ask:'direct',q:[1],a:[1],quote:'脖子前头',subject:'self',state:'partial'};
const position=q=>audit({id:'B03.01',name:'肿块位置',source:'patient'},q0,[{id:1,q,role:'患者',a:'我脖子前头摸着个疙瘩。'}]);
assert.equal(position('您这次怎么住进来了？').ask,'volunteer');
assert.equal(position('您怎么住院的？肿块位置在哪边？').ask,'direct');
assert.equal(position('是脖子前头吗？').ask,'direct');
