const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {readInterview:read,withoutPracticeHints:clean}=vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../work/ingest.js'),'utf8')+'\n({readInterview,withoutPracticeHints})');
const fixture=process.argv[2];
if(fixture&&fs.existsSync(fixture)){
 for(const [i,ss] of JSON.parse(fs.readFileSync(fixture,'utf8')).sessions.entries()){
  const a=read(ss.raw);
  assert.equal(a.turns.length,29+i);assert.equal(a.ambiguous,false);
  const b=read(ss.raw.split('\n').map((l,n)=>'['+String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')+'] '+l.replace(/^护生：/,'护理学生：').replace(/^患者：/,'虚拟患者：')).join('\r\n'));
  assert.deepEqual(a,b);
 }
}
const data=read('\uFEFF第1轮\n[00:00] 虚拟患者：你好。\nT2 [00:01.800] 护理学生：几时？\n【00:02】家属：我记得是 08:30。\n3. 护士: 还有什么？\nAISP: 有一点：会咳嗽。\nQ: 怎么称呼？\nA: 我姓李。');
assert.equal(data.ambiguous,false);assert.equal(data.turns[0].q,'');assert.equal(data.turns[1].role,'家属');assert.equal(data.turns[1].a,'我记得是 08:30。');assert.equal(data.turns[2].a,'有一点：会咳嗽。');assert.equal(data.turns[3].id,4);
const err=read('问：几点\n护士：还有呢\n患者：没了\n护生：后来呢');
assert(err.ambiguous);assert.equal(err.turns[0].q,'几点 还有呢');assert.equal(err.turns[1].q,'后来呢');assert.equal(err.turns[1].a,'');
assert(read('护生：你好\n患者：[听不清]').ambiguous);
for(const t of ['','护士：你好','患者：谢谢','患者：谢谢\n护生：你好','护士：你好。 患者：谢谢','系统：测试\n护士：你好\n患者：好','护生：你好\n患者：好\n'.repeat(501)])assert.throws(()=>read(t));
assert.throws(()=>read('护生：你好\n患者：好\n未知：再见'),/第 3 行/);

const mixed=read('护生：今天怎么样？\n患者：好多了。\n护生：测生命体征。\n系统：【体格检查结果｜当前｜生命体征】T 36.6 ℃，P 82 次/分，R 18 次/分，BP 112/72 mmHg\n【体格检查结果｜当前｜血氧】98%\n护生：听诊肺部。\n【体格检查结果｜当前｜肺部听诊】呼吸音清\n【辅助检查结果｜入院时｜动脉血气】低氧\n护生：调阅入院时血气\n【辅助检查结果｜入院时｜动脉血气】PaO₂ 55 mmHg\n【护理评估结论】有其他问题\n护士：其他病史？\n患者：我有其他疾病。');
assert.equal(mixed.turns.length,1);
assert.deepEqual(Array.from(mixed.objective,o=>o.row),[41,43,48]);
assert(!JSON.stringify(mixed).includes('低氧')&&!JSON.stringify(mixed).includes('98%'));
assert.equal(read('护士：您好\n患者：您好\n【体格检查结果｜当前｜血压】血压正常').objective,undefined);
const sample='您咳出来的痰是什么颜色的？';
const hint='【练习提示】可以这样问：“'+sample+'”';
const pair='护生：怎么不舒服？\n患者：我这两天咳嗽。';
const repeat='护生：'+sample+'\n患者：白色。';
for(const prefix of ['','AISP：','系统: ','第3轮 00:32 【患者】：','[00:21] 护生：','【家属】：','[虚拟患者] 12:34:56：']){
 const guided=pair+'\r\n'+prefix+hint;
 assert.deepEqual(read(guided),read(pair));
 assert.deepEqual(read(guided+'\n'+repeat),read(pair+'\n'+repeat));
 assert.equal(clean(guided).trim(),pair);
}
const combined='护生：有没有痰？\n家属：我看他有时吐点痰。';
assert.deepEqual(read(combined+' 【练习提示】示范问法：护生：'+sample),read(combined));
assert.deepEqual(read(pair+'\n护生：测血氧。\n'+hint+'\n【体格检查结果｜当前｜血氧】98%'+hint).objective[0].text,'【当前｜血氧】98%');
assert.equal(read(pair+'\n'+hint+'\n【体格检查结果｜当前｜血氧】98%').objective,undefined);
assert.throws(()=>read('护生：哪里不舒服？\n患者：'+hint),/至少导入一组/);
assert.throws(()=>read(pair+'\n'+hint+'\n未知：其他人'),/第 4 行/);
assert.equal(clean(pair+'\n'+repeat),pair+'\n'+repeat);
assert.equal(clean('护生：我说的“【练习提示】”是指什么？'),'护生：我说的“【练习提示】”是指什么？');
console.log('readInterview passed including scoped examination reports and practice hints');
const plain='护生：怎么不舒服？\n患者：我这两天咳嗽。';
for(const tagged of [
 '[2027-01-01 11:20:00] 我：怎么不舒服？\n【2027-01-01 11:20:01】AISP患者：我这两天咳嗽。 [练习提示] 可以问痰色',
 '考生 11:20:00：怎么不舒服？\n虚拟病人： [11:20:03] 我这两天咳嗽。\n【练习提示：可以问痰色】',
 '11:20:00\n实习护士\n怎么不舒服？\nAISP\n我这两天咳嗽。',
 '用户：怎么不舒服？\nAI患者：我这两天咳嗽。\n我：【护理评估结论】未核实\n我：走路气短吗\n患者：会',
 '护理实习生：怎么不舒服？\n病人：我这两天咳嗽。'
])assert.deepEqual(read(tagged),read(plain));
for(const invalid of ['护生：\n患者：怎么了','今天早上开始\n有点咳嗽','我：在哪？ AISP：在这里','我：\n其他人：好的'])assert.throws(()=>read(plain+'\n'+invalid));
assert.equal(read('考生：几点开始？\n患者：08:30开始。').turns[0].a,'08:30开始。');
console.log('PASS labelled exports: dated timestamps, speaker rows, practice hints and conclusion boundaries.');
