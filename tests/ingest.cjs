const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../work/ingest.js'),'utf8')+'\nreadInterview');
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
console.log('readInterview passed including scoped examination reports');
