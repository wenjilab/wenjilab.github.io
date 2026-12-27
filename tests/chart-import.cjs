// Run after python3 build.py. The fixtures below are synthetic, not patient records.
const assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts());
const {matchChart,paperEntries,paperSheets,paperCandidates,S,analyze,forms}=run('({matchChart,paperEntries,paperSheets,paperCandidates,S,analyze,forms:CATALOG.forms})');
for(const [code,row] of [['A03.03',4],['A03.05',5],['A03.06',5]]) {
 assert.equal(S.state(S.create('custom'),code).row,row,code+' 应对应入院评估单原有栏目');
}
// Exporting or cloning a chart must not enable random replacement of its facts.
const isGenerated=run('hasProfile');
const imported=S.create('custom');
for(const [id,value] of [['A01.05','模拟市'],['A04.01','本人陈述']])S.write(imported,id,{value,mode:'direct',exam:true});
assert.equal(isGenerated(S.validateImport(imported)),false);
imported.importedChart=true;
S.write(imported,'A01.05',{note:'补充说明'});
const restored=S.validateImport(JSON.parse(JSON.stringify(imported)));
assert.equal(restored.importedChart,true);
assert.equal(isGenerated(restored),false);
assert.equal(isGenerated(S.validateImport(run("seedProfile(S.create('custom'))"))),true);
function parse(text) {
 const matches=matchChart(text),byCode=new Map();
 for(const r of matches){
  assert(S.basics.has(r.code));assert(!byCode.has(r.code));assert(text.includes(r.quote));
  byCode.set(r.code,r)
 }
 return byCode
}
const a=parse('患者，女，52岁。主诉：右上腹疼痛2天。既往史：高血压病史10年。家族史：父亲有糖尿病。体格检查：T 38.5℃，P 98次/分，BP 140/80 mmHg。');
assert.equal(a.get('A01.03').quote,'52岁');
assert(!a.get('C01.02').quote.includes('糖尿病'));
assert(a.get('D04.05').quote.includes('父亲'));
assert.equal(a.get('P02.01').source,'document');assert(a.get('P02.01').quote.includes('98'));
const b=parse('现病史：平时咳白痰，近3天痰色变黄，黏稠，痰量不清。无发热，否认胸痛、咯血。');
assert(!b.get('H01.03').selected);assert(b.get('H01.03').quote.includes('痰量不清'));
assert.equal(b.get('B04.04').quote,'无发热，否认胸痛、咯血');assert(!b.get('B03.01'));
const c=parse('家属代述：女，6岁。过敏史：青霉素过敏。药物过敏史：否认药物过敏。');
assert.equal(c.get('A01.03').source,'family');assert(!c.get('C05.01').selected);
const q=S.create('custom','测试'),code='A01.03';
S.write(q,code,{exam:true,mode:'direct',source:'patient',value:'设定值绝不可进入打印单'});
const record={raw:'护生：您今年多大了？\n患者：今年六十八岁。',complete:true,manual:{}};
const before=analyze(q,record);
assert(!paperSheets(before).includes('设定值'));assert(!paperSheets(before).includes('六十八岁'));
record.manual[code]={status:'ok',turn:1};
const after=analyze(q,record);
assert(paperSheets(after).includes('六十八岁'));assert(!paperSheets(after).includes('设定值'));
record.raw='护士：今年多大了？\n家属：今年六十八岁。';
assert(!paperSheets(analyze(q,record)).includes('六十八岁'));
record.raw='护士：您今年多大？\n患者：不清楚。';
assert.equal(paperEntries(analyze(q,record)).fields.size,0);
run('showDemo()');
const out=run('analysis()'),stable=JSON.stringify(out);
const report=paperSheets(out);
assert.equal(forms.length,53);assert.equal(new Set(forms.map(f=>f.section)).size,5);
assert.equal((report.match(/data-field="/g)||[]).length,53);
for(const f of forms)assert(report.includes('data-field="'+f.id+'"'));
assert(!report.includes('周建华'));
const extra=paperCandidates(out);
assert(extra.some(r=>r.id==='age'));assert(!extra.some(r=>out.rows.some(e=>r.code===e.code)));
const supplemented=paperSheets({...out,rows:[...out.rows,...extra]});
assert(supplemented.includes('72岁')&&supplemented.includes('周建华'));assert(!supplemented.includes('说不出多少'));
assert.equal(stable,JSON.stringify(out));assert.equal(stable,JSON.stringify(run('analysis()')));
console.log('Checked literal quotes, family, negation, uncertainty, objective findings, manual evidence, demo, supplemental answers and all 53 print fields.');
