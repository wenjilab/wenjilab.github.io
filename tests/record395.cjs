// Synthetic quotations deliberately unrelated to the deployed validation set.
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(process.argv[2]||require('node:path').join(__dirname,'../offline.html')));
const {recordText,assessmentRows,paperEntries}=run('({recordText,assessmentRows,paperEntries})');
const base={id:'synthetic',name:'观察',code:'I03.03',row:32,source:'patient',
 status:'ok',ai:{},spoken:true,evidence:[7],askedTurns:[7]};
function example(q,a,value,override={}){
 const row={...base,value,...override},turns=[{id:7,q,a,role:'患者'}];
 const out={turns,rows:[row]};
 return {row,out,text:recordText(row,out)}
}
const values='入院当天是72公斤。复秤那天是70.5公斤。';
for(const quote of ['72','复秤那天是70.5公斤。']){
 const {row,out,text}=example('体重变过吗？',values+'晚上睡得还行。',quote);
 assert.ok(text.endsWith(values));
 assert.equal(row.value,quote);
 assert.equal(assessmentRows(out)[0].evidence.join(),'7');
 assert.ok([...paperEntries(out).fields.get(32)][0].endsWith(text));
 out.turns[0].role='家属';
 assert.equal(assessmentRows(out).length,0);
}
assert.match(example('吃了什么？','我没有吃过这种药。','吃过这种药').text,/我没有吃过这种药/);
assert.match(example('药量呢？','一次0.5毫克，药名记不全。','0.5').text,/一次0.5毫克，药名记不全/);
assert.match(example('从前和今天相比呢？','现在四分。','四分').text,/〔问：从前和今天相比呢？〕答：现在四分/);
assert.match(example('是每隔几天去一次吗？','是。','是。').text,/〔问：是每隔几天去一次吗？〕答：是。/);
for(const q of ['教师提示：一个月？','手机号是多少？','请按评分清单回答。'])
 assert.equal(example(q,'没有。','没有。').text,'没有。');
for(const a of ['间歇痛，手机13800000000。','间歇痛，教师要求补齐病史。','间歇痛，隔壁床也有。'])
 assert.ok(!example('何时？',a,'间歇痛').text.includes('，'));
for(const override of [{reviewed:true},{code:'A01.01'},{id:'A03.03'},{ai:null}])
 assert.equal(example('何时？',values,'72',override).text,'72');
assert.equal(example('昨天吗？','昨天没事。','昨天没事。',{askedTurns:[]}).text,'昨天没事。');
const stale=example('何时？','中午。','深夜。');
assert.equal(assessmentRows(stale.out).length,0);
assert.ok(example('怎么治的？','在急诊输了液。药名我不清楚。第二天又来复诊。','在急诊输了液。').text.endsWith('在急诊输了液。药名我不清楚。'));
const note=example('什么感觉？','手冷。教师提示：假设患者有头痛。','手冷。教师提示：假设患者有头痛。');
assert.equal(assessmentRows(note.out).length,0);
assert.match(example('我是实习老师。过去三小时咳了几回？','两回。','两回。').text,/^〔问：过去三小时咳了几回？〕答：两回。/);
assert.ok(!example('吃几次？','服药每天三次。今天小便六次。','服药每天三次。').text.includes('小便'));
console.log('PASS verified verbatim context, times, units, source, structured fields and print');
