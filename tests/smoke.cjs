const fs=require('fs'),vm=require('vm'),assert=require('assert/strict'),path=require('path'),{execFileSync}=require('child_process');

// Check the actual catalog first. Historical UI and scoring assertions use their
// own VM with a fixed reference catalog so normal publishing does not break them.
function readScripts(filename=process.argv[2]||path.join(__dirname,'../offline.html')){
  const html=fs.readFileSync(filename,'utf8');
  const scripts=[...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)]
    .filter(m=>!m[0].startsWith('<script type="application/json"')).map(m=>m[1]).join('\n');
  assert.ok(scripts.length,'No application script found');
  return scripts;
}
const seedLine=/^const\s+LIBRARY_SEED\s*=\s*([^\r\n]+);[ \t]*$/m;
function unpackSeed(scripts){
  const found=scripts.match(seedLine);
  assert.ok(found,'Expected a self-contained offline HTML with LIBRARY_SEED');
  const seed=JSON.parse(found[1]);
  assert.ok(Array.isArray(seed.cases),'Missing cases in offline library');
  return seed;
}
function fixtureScripts(scripts){
  const seed=unpackSeed(scripts);
  seed.cases=JSON.parse(fs.readFileSync(path.join(__dirname,'fixtures','v22-cases.json'),'utf8'));
  return scripts.replace(seedLine,()=> 'const LIBRARY_SEED='+JSON.stringify(seed)+';');
}
function makeHarness(){
const els=new Map();
function node(id=''){return {id,innerHTML:'',textContent:'',value:'',dataset:{},classList:{add(){},remove(){},toggle(){}},style:{},attributes:{},children:[],on:{},addEventListener(name,fn){(this.on[name]??=[]).push(fn)},setAttribute(k,v){this.attributes[k]=v},replaceChildren(){this.children=[]},getAttribute(k){return this.attributes[k]},append(...arr){this.children.push(...arr)},appendChild(c){this.children.push(c)},remove(){},focus(){},showModal(){this.open=true},close(){this.open=false},cloneNode(){return {...node(),outerHTML:''}},querySelectorAll(){return []},querySelector(){return node()},closest(){return this},scrollIntoView(){}}}
const get=id=>{if(!els.has(id))els.set(id,node(id));return els.get(id)};
const document=Object.assign(node(),{getElementById:get,body:node(),documentElement:node(),createElement:node,createElementNS:node,createDocumentFragment:node}),window=Object.assign(node(),{document,scrollTo(){},matchMedia(){return {matches:false}}});
const location=new URL('file:///aisp/working-copy/offline.html');
window.location=location;
const ctx=vm.createContext({crypto,document,window,console,TextEncoder,TextDecoder,Blob,File,URL,Response,Request,AbortController,structuredClone,confirm:()=>true,navigator:{clipboard:{async writeText(t){ctx.pasted=t}}},XMLSerializer:class{},setTimeout:()=>0,clearTimeout(){},setInterval:()=>0,clearInterval(){},requestAnimationFrame:cb=>cb(),location});
const run=s=>vm.runInContext(s,ctx);
ctx.assert=assert;const snapshots={};
function snap(k){const markup=['nav','app','pop'].map(id=>get(id).innerHTML).join('\n');assert.ok(markup.length>120,k+' missing markup');assert(!/\b(undefined|NaN)\b/.test(markup),k+' invalid markup');snapshots[k]=markup}
async function click(a,v=''){const el=node();el.dataset={a,v};for(const fn of document.on.click)await fn({target:el,preventDefault(){}})}

return {get,ctx,document,window,node,run,snap,click,snapshots};
}
function realCatalog(scripts){
  const {get,run}=makeHarness();
  const cases=unpackSeed(scripts).cases;
  run(scripts);
  assert.equal(run('page'),'home');
  assert.match(get('app').innerHTML,/data-a="nav"\s+data-v="cases"/);
  assert.doesNotMatch(get('app').innerHTML,/data-a="setup"|class="current-banner"|id="caselist"/);
  run("goto('cases')");
  const ids=cases.map(c=>c.id).sort();
  assert.equal(new Set(ids).size,ids.length,'Duplicate IDs in active case catalog');
  assert.deepEqual(Array.from(run('S.templates.keys()')).sort(),ids);
  assert.deepEqual(Array.from(run('visibleCases().map(v=>v.id)')).sort(),ids);
  const rendered=[...get('app').innerHTML.matchAll(/data-a="setup"\s+data-v="([^"]*)"/g)].map(m=>m[1]).sort();
  assert.deepEqual(rendered,ids,'Case cards must cover the whole active catalog');
  assert.equal(run('wk().sessions.length'),0);
  return cases;
}
async function checkRealCatalog(scripts){
  const cases=realCatalog(scripts);
  const {run,ctx,document,click,get}=makeHarness();
  run(scripts);
  const shared=cases.find(c=>c.id==='laparoscopic-cholecystectomy');
  if(shared&&!shared.catalogGroup&&shared.dept==='肝胆胰外科'){
   await click('nav','cases');await click('category','外科');
   for(const group of ['普通外科','肝胆胰外科','']){
    await click('specialty',group);
    assert.equal(run('visibleCases().filter(d=>d.id==="laparoscopic-cholecystectomy").length'),1);
   }
   await click('resetCases')
  }
  const nativeQuery=document.querySelector;
  document.querySelector=selector=>selector.includes('name="chief"')?{value:'0'}:nativeQuery(selector);
  let total=0;
  for(const entry of cases){
    await click('nav','cases');
    await click('setup',entry.id);
    assert.match(get('pop').innerHTML,/data-a="adopt"/);
    await click('adopt',entry.id);
    assert.equal(run('page'),'info','Cannot open '+entry.id);
    assert.equal(run('def()?.id'),entry.id);
    assert.equal(run('def()?.version'),entry.version);
    assert.equal(run('p().chief'),entry.chiefs[0]);
    assert.equal(run('wk().sessions.length'),0);
    if(entry.profile&&!entry.config){
      const ids=run('presetProfileIds(p())');
      assert.equal(ids.length,entry.reporter==='family'?15:14,entry.id);
      for(const id of ids){
        ctx.rowId=id;
        const c=run('S.state(p(),rowId)');
        assert(c.exam&&run('isGiven(p(),S.state(p(),rowId))'),entry.id+' registration '+id);
        assert.ok(get('app').innerHTML.includes('data-info-check="'+c.code+'"'),entry.id+' missing '+id)
      }
    }
    await click('phase','form');assert.equal(run('page'),'info');
    await click('confirmInformation');assert.equal(run('page'),'form',get('msg').textContent);
    assert.doesNotMatch(get('app').innerHTML,/data-info-field=|data-exam="A01.01"/);
    await click('nav','record');assert.equal(run('page'),'record');
    await click('copyRecord');assert.equal(ctx.pasted,run('authoredText()'));
    await click('phase','docs');await click('copy');
    assert.match(ctx.pasted,/分项披露规则/);
    await click('phase','data');
    assert.match(get('app').innerHTML,/data-a="paste"/);
    ctx.checkId=entry.id;
    run(`for (const chief of S.templates.get(checkId).chiefs){
      const plan=S.createFromTemplate(checkId,chief);
      assert.equal(S.definition(plan).id,checkId);
      assert.equal(plan.chief,chief);
      assert.ok(S.patient(plan).length);
      assert.ok(S.reference(plan).length);
      assert.ok(S.collection(plan).length);
    }`);
    total+=entry.chiefs.length;
  }
  console.log('Checked active library with',cases.length,'cases and',total,'chief complaints.');
}
module.exports={makeHarness,readScripts,fixtureScripts,realCatalog};
if(require.main===module)(async()=>{
const actual=readScripts();
await checkRealCatalog(actual);
const copdHarness=makeHarness();copdHarness.run(actual);require("./copd.cjs")(copdHarness.run);
require("./specialty.cjs")(copdHarness.run);
const scripts=fixtureScripts(actual);
const {get,run,ctx,document,click,snap,snapshots}=makeHarness();
run(scripts);
run("let log;download=(name,d,type)=>{log={name,d,type}};");
snap('initial');
assert.equal(run('anyUnsaved()'),false);
assert.equal(run('N.ordered.length'),43);
assert.match(get('nav').innerHTML,/问迹/);
assert.match(get('app').innerHTML,/问迹 · 护理问诊教学与评价系统/);
assert.equal(run('CATALOG.cases.length'),45);
assert.equal(run('CATALOG.cases.flatMap(d=>d.chiefs).length'),90);
assert.equal(run('Object.keys(CATALOG.parents).filter(k=>k!=="X01").length'),87);
assert.equal(run('CATALOG.parents.X01.name'),'独立清单');
assert.equal(run('wk().sessions.length'),0);
assert.equal(run('visibleCases().length'),45);
assert.equal(run('page'),'home');
assert.match(get('app').innerHTML,/data-a="create"/);
assert.match(get('app').innerHTML,/WENJI/i);
assert.doesNotMatch(get('nav').innerHTML,/data-a="resumeEditing"/);
await click('nav','cases');snap('catalog');
assert.equal(run('page'),'cases');
assert.equal((get('app').innerHTML.match(/class="specialty-icon"/g)||[]).length,45);
assert.ok(get('app').innerHTML.includes('class="scan-art"'));
// Secondary filters follow the active catalog, including the older compatibility fixture.
assert.equal((get('app').innerHTML.match(/data-a="specialty"/g)||[]).length,41);
assert.match(run('specialtyRow()'),/data-a="specialty"[^>]*>全部<\/button>/);
assert.doesNotMatch(run('specialtyRow()'),/data-a="allDepts"/);
const subgroups=['胃肠外科','结直肠外科','甲状腺外科'];
for(const [cat,allSections] of run('N.groups')){
 const depts=allSections.filter(d=>!subgroups.includes(d));
 await click('category',cat);
 if(cat==='外科'){
  assert.match(run('specialtyRow()'),/>全部<[\s\S]*>骨科<[\s\S]*>基本外科<[\s\S]*>肝外科</);
  assert.doesNotMatch(run('specialtyRow()'),/>胃肠外科<|>甲状腺外科<|>结直肠外科</);
 }
 assert.equal(run('deptFilter'),'');
 assert.equal((get('app').innerHTML.match(/data-a="specialty"/g)||[]).length,depts.length+1);
 for(const dept of depts){
  await click('specialty',dept);
  assert.equal(get('dept').value,dept);
  if(dept==='普通外科'){
   assert.match(get('generalBranches').innerHTML,/全部<[\s\S]*本组病例<[\s\S]*胃肠外科<[\s\S]*结直肠外科<[\s\S]*甲状腺外科</);
   const ids=Array.from(run('visibleCases().map(v=>v.id)')).sort(),partition=[];
   for(const leaf of ['普通外科',...subgroups]){
    await click('surgicalLeaf',leaf);
    assert.equal(run('visibleCases().length'),run('N.byDept.get(generalLeaf).length'));
    assert.ok(run('visibleCases().every(v=>v.dept===generalLeaf)'));
    partition.push(...run('visibleCases().map(v=>v.id)'))
   }
   assert.deepEqual(partition.sort(),ids);
   await click('surgicalLeaf','');
   assert.deepEqual(Array.from(run('visibleCases().map(v=>v.id)')).sort(),ids);
   continue
  }
  assert.equal(run('visibleCases().length'),run('N.byDept.get(deptFilter).length'));
  assert.ok(run('visibleCases().every(v=>v.dept===deptFilter)'));
 }
 await click('specialty','');
 assert.equal(run('typeCat'),cat);
 assert.equal(run('deptFilter'),'');
}
await click('resetCases');
assert.equal(run('visibleCases().length'),45);
await click('caseDisplay','list');snap('list');
await click('bookmark','copd');await click('category','已收藏');snap('bookmarks');
assert.equal(run('visibleCases().length'),1);assert.equal(run('visibleCases()[0].id'),'copd');
await click('bookmark','copd');assert.equal(run('visibleCases().length'),0);
await click('resetCases');await click('caseDisplay','card');
run("caseQuery='慢阻肺';assert.equal(visibleCases().length,1);caseQuery='COPD';assert.equal(visibleCases()[0].id,'copd');caseQuery='便血';assert.equal(visibleCases().map(v=>v.id).sort().join(','),'hemorrhoids,lgib');caseQuery='柏油样黑便';assert.equal(visibleCases().length,1);assert.equal(visibleCases()[0].id,'ugib');caseQuery=''");
assert.equal(run('anyUnsaved()'),false);
await click('settings');snap('settings');await click('close');

await click('theory');snap('reference');await click('close');
await click('setup','copd');snap('chooseChief');await click('close');
document.querySelector=()=>({value:'0'});await click('adopt','copd');assert.equal(run('page'),'info');snap('info');
await click('confirmInformation');assert.equal(run('page'),'form');
ctx.referenceId=run('activeId');
await click('phase','form');snap('form');await click('preview');snap('checklist');await click('close');await click('edit','amount');snap('edit');await click('close');
await click('phase','docs');snap('docs');await click('copy');
assert.match(ctx.pasted,/分项披露规则/);
await click('txt');assert.equal(ctx.pasted,run('log.d'));
await click('area','evaluate');snap('evaluationHome');assert.equal(run('page'),'evalHome');
assert.match(get('app').innerHTML,/WENJI/i);
assert.match(get('app').innerHTML,/data-a="nav"\s+data-v="data"/);
assert.match(get('app').innerHTML,/data-a="demo"/);
assert.doesNotMatch(get('app').innerHTML,/id="session"|id="dataList"|class="stats"|id="dropzone"/);
assert.doesNotMatch(get('nav').innerHTML,/data-a="resumeEditing"|class="sidecase"/);
await click('nav','data');snap('intake');assert.equal(run('page'),'data');
await click('demo');snap('demo');assert.equal(run('anyUnsaved()'),false);
const beforeFiltering=run("JSON.stringify(analysis())");
assert(get('app').innerHTML.includes('data-topic="咳痰"'));
await click('topic','咳痰');
assert.equal(run('chartTopic'),'咳痰');assert.equal(run('displayedTurn'),4);
assert.equal(run('evidenceTurns(activeChart,chartTopic).map(t=>t.id).join(",")'),'4,7,8,29');
assert(get('review-line').innerHTML.includes('第 4 轮'));
get('turn-slider').value='0';
await click('scrub','1');assert.equal(run('displayedTurn'),7);
assert(get('turn-sample').innerHTML.includes(run('activeChart.turns[6].a')));
run('moveTurn(999)');assert.equal(run('displayedTurn'),29);
await click('topic','吸入用药');assert.equal(run('displayedTurn'),11);
run('moveTurn(999)');assert.equal(run('displayedTurn'),30);
await click('topic','吸入用药');assert.equal(run('chartTopic'),'');
assert.equal(run("JSON.stringify(analysis())"),beforeFiltering);
assert.equal(run('anyUnsaved()'),false);
run(`const longTurns=Array.from({length:300},(_,i)=>({id:i+1,q:'模拟提问',a:'模拟回答',role:'患者'}));
let trialChart=timeline({turns:longTurns,rows:analysis().rows});
assert(trialChart.includes('--track-w:8844px'));assert(trialChart.includes('第300轮'));
`);

run(`const tally=ss=>{const c=counts(analysis(ss).rows);return [c.ok,c.partial,c.review,c.document,c.miss,c.skip].join(',')};
const expected=['10,2,3,2,0,0','10,3,2,2,0,0','11,2,2,2,0,0','12,2,1,2,0,0'];
for(const [i,record] of included().entries()){
 assert.equal(turnLen(record),29+i);assert.equal(tally(record),expected[i]);console.log(record.id,turnLen(record),tally(record));
}
assert(comparison().includes('80%'));
resultCsv(true);assert.equal(log.d.split('\\r\\n').length,69);
wk().sessions[0].included=false;resultCsv(true);assert.equal(log.d.split('\\r\\n').length,52);
assert(!log.d.includes(',"未问痰量",'));wk().sessions[0].included=true;
step('D');assert(baseline(eligible(analysis().rows)));assert(!anyUnsaved())
`);
snap('demoD');
await click('phase','compare');snap('compare');await click('matrix','1|tech');snap('matrix');await click('close');
await click('returnPractice');assert.equal(run('wk().sessions.length'),0);
await click('paste');snap('paste');get('recordName').value='原记录私有标签';get('rawText').value=run('rawCases.B');
run('pastePreview()');assert(!get('recordFull').disabled);get('recordFull').checked=true;await click('addRecord');snap('uploaded');
assert.equal(run('tally(cur())'), '10,3,2,2,0,0');assert.equal(run('page'),'results');assert.match(get('app').innerHTML,/67%/);
assert.equal(run('anyUnsaved()'),true);
const recentKey = [...get('nav').innerHTML.matchAll(/data-a="resumeRating"\s+data-v="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)]
  .find(entry=>entry[2].includes('原记录私有标签'))?.[1];
assert.ok(recentKey,'The newly evaluated record must be available in the sidebar');
await click('area','evaluate');snap('evaluationReturning');
assert.equal(run('page'),'evalHome');
assert.doesNotMatch(get('app').innerHTML,/id="session"|id="dataList"|class="stats"|id="dropzone"/);
await click('resumeRating',recentKey);
assert.equal(run('page'),'results');assert.equal(run('analysisTab'),'charts');
assert.equal(run('cur().title'),'原记录私有标签');
assert.match(get('app').innerHTML,/67%/);
await click('phase','detail');snap('detail');await click('detail','tech');snap('tech');
get('judgement').value='ok';get('judgeTurn').value='0';await click('judge','tech');assert.match(get('feedbackErr').textContent,/轮次/);
get('judgement').value='miss';get('judgeNote').value='';await click('judge','tech');assert.match(get('feedbackErr').textContent,/理由/);
get('judgement').value='review';get('judgeTurn').value='28';get('judgeNote').value='私密复核备注';await click('judge','tech');
assert.equal(run('cur().manual.tech.turn'),28);assert.equal(run("analysis().rows.find(r=>r.id==='tech').status"),"review");
await click('phase','review');snap('contrast');await click('phase','draft');snap('draft');
assert.match(run('draft()'),/〔第/);await click('draftCopy');assert.equal(ctx.pasted,run('draft()'));
await click('phase','charts');await click('export');snap('exports');
await click('feedback');snap('preview');
get('feedbackTitle').value='个人反馈';get('feedbackComment').value='建议核对用药。';await click('saveFeedback');
const feedback=run('log.d');assert.match(feedback,/<title>问迹 · 个人反馈<\/title>/);assert.match(feedback,/<b>问迹<\/b>/);assert.match(feedback,/个人反馈/);assert.match(feedback,/建议核对用药/);
for(const key of ['原记录私有标签','私密复核备注','分项披露规则','CATALOG',run('analysis().turns[3].q')])assert(!feedback.includes(key),key);
const feedbackScript=feedback.match(/<script>([\s\S]*?)<\/script>/)[1];run(feedbackScript);
await click('files');snap('files');await click('bundle');
run(`let persisted=JSON.parse(log.d);assert.equal(persisted.sessions.length,1);
assert(!anyUnsaved());loadPlan(persisted);assert.equal(p().id,persisted.p.id);assert.equal(cur().id,persisted.sid);
assert.equal(cur().manual.tech.note,'私密复核备注');assert.equal(cur().raw,rawCases.B);assert(!anyUnsaved());
saveLocal(false);assert(!JSON.parse(log.d).sessions);
`);
await click('phase','data');snap('dataList');await click('viewRaw',run('cur().id'));snap('raw');await click('close');
ctx.inputfiles=[new File(['[00:01] 护理学生：您咳痰吗？\r\n[00:02] 虚拟患者：有，痰黄。'],'模拟练习.txt'),new File(['系统：不正确的输入'],'异常.txt')];
await run('stageFiles(inputfiles)');snap('fileCheck');assert.match(get('pop').innerHTML,/异常.txt/);
get('full_0').checked=false;await click('acceptFiles');
run(`assert.equal(wk().sessions.length,2);assert.equal(cur().complete,false);assert.equal(analysis().turns.length,1);
cur().manual.amount={status:'miss',turn:0,note:'测试'};assert(analysis().rows.every(r=>r.status!=='miss'));cur().manual={};
assert(analysis().warnings.some(x=>x.includes('片段')));
`);
snap('fragment');await run('stageFiles(inputfiles)');assert.match(get('pop').innerHTML,/同名同内容/);await click('cancelFiles');
await click('clone');assert.equal(run('wk().sessions.length'),0);
run(`newRecord('测试',rawCases.B,true);S.write(p(),'color',{when:'修改测试'});assert.equal(analysis().rows.find(r=>r.id==='color').status,'review');
for(let item of CATALOG.cases){
 let x=S.createFromTemplate(item.id,item.chiefs[0]);spaces.set('test',makeWork(x));activeId='test';
 for(let f of [formPage,resultsPage,docsPage,dataPage])assert(f().length>100);
 for(const doc of docs){docTab=doc[0];assert(documentText())}
 const raw=rawCases.C;newRecord('C',raw,true);analysisTab='charts';assert(!resultsPage().includes('NaN'));
 for(let tab of ['detail','review','compare','draft']){analysisTab=tab;assert(!resultsPage().includes('undefined'))}
}
`);
run(`activeId=referenceId;wk().sid=persisted.sid;let savedBefore=analysis().rows.find(r=>r.id==='amount');
assert.equal(savedBefore.status,'partial');
cur().manual.amount={status:'ok',turn:0,note:'无关联轮次'};
assert.equal(analysis().rows.find(r=>r.id==='amount').status,'partial');
cur().manual.amount={status:'ok',turn:8,note:'流程测试'};
assert.equal(analysis().rows.find(r=>r.id==='amount').status,'partial');
assert(!analysis().rows.find(r=>r.id==='amount').reviewed);
delete cur().manual.amount;
const altered=JSON.parse(JSON.stringify(persisted));altered.sessions[0].title='<b>用户文本</b>';altered.p.title='<b>输入</b>';loadPlan(altered);goto('results');
assert(!resultsPage().includes('<b>用户文本</b>'));assert(!resultsPage().includes('<b>输入</b>'));
`);
if(process.argv[3]){
 ctx.v2plan=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
 run("loadPlan(v2plan);assert.equal(cur().id,'B');assert.equal(included().length,4);assert.equal(tally(cur()),expected[1]);assert(wk().demo)");
 console.log("V2 compatibility checked.");
}
execFileSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['-c',`import sys,json,collections,lxml.html as h
pages=json.loads(sys.stdin.buffer.read().decode('utf-8'))
for name,x in pages.items():
 page=h.fragment_fromstring(x,create_parent='div')
 duplicates=[i for i,c in collections.Counter(page.xpath('//*[@id]/@id')).items() if c>1]
 assert not duplicates,(name,duplicates)
 assert page.xpath('//nav/button/@data-v')==['build','evaluate'],name
 assert [''.join(b.itertext()).strip() for b in page.xpath('//nav/button')]==['病历编制','问诊评价'],name
 assert len(page.xpath('//h1'))==1,name
 if name in ['demo','demoD','uploaded']:
  assert set(page.xpath('//svg[@class="plot"]/@id'))=={'radar','timeline','network'},name
print('Checked',len(pages),'rendered states, two main sections and all three chart types.')`],{input:JSON.stringify(snapshots),stdio:['pipe','inherit','inherit']})
console.log('Passed clipboard, forms, file upload, demos, manual review, JSON, CSV, feedback, 45 fixture cases and 7 document types.');
})().catch(e=>{console.error(e.message,e.stack.split('\n').slice(-9));process.exitCode=1})
