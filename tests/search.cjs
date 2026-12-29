const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');

const root=path.join(__dirname,'..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
function section(file,from,to){
 const s=read('work/'+file+'.js'),a=s.indexOf(from),b=s.indexOf(to,a);
 assert.ok(a>=0&&b>a,'Cannot extract '+from);
 return s.slice(a,b)
}
// Use the same bundle reader, validation, version selection and ordering as
// publication. Tests also run before the static files have been regenerated.
const python=process.env.PYTHON||(process.platform==='win32'?'python':'python3');
const cases=JSON.parse(execFileSync(python,['-B','-c',
 "import build;print(build.encode(build.read_cases(build.BASE/'cases')))"],
 {cwd:root,encoding:'utf8',env:{...process.env,PYTHONIOENCODING:'utf-8'},maxBuffer:32*1024*1024}));
const templates=new Map(cases.map(c=>[c.id,c]));
const context={profileName:q=>q.who||'',Studio:{templates},DEMO_TEMPLATE:templates.get('copd'),localArchive:{list:()=>[]}};
vm.runInNewContext([
 read('work/search.js'),
 section('engine','const CaseNavigation =','const glyphs='),
 'const S=Studio,N=CaseNavigation,deptFilter="",typeCat="全部";let caseQuery="";',
 section('welcome','function welcomeMatches','function hideWelcomeMatches'),
 section('editor','function visibleCases','function caseCards'),
 'globalThis.home=q=>welcomeMatches(false,q).map(a=>a[1]);',
 'globalThis.list=q=>{caseQuery=q;return visibleCases().map(v=>v.id)};'
].join('\n'),context);
const {home,list}=context;
for(const [q,id] of [
 ['高血压','essential-hypertension'],['冠心病','multivessel-cad'],['胆结石','symptomatic-gallstones'],
 ['脑梗塞','ischemic-stroke'],['manzufei','copd'],['tangniaobing','type2-diabetes'],['肺炎','cap-pneumonia'],['糖尿病','type2-diabetes'],
 ['慢阻肺','copd'],['心梗','acute-chest-pain'],['脑梗','ischemic-stroke'],
 ['阑尾炎','appendicitis'],['甲状腺','thyroid-nodule'],['胃肠炎','pediatric-gastroenteritis'],
 ['慢阻飞','copd'],['糖尿并','type2-diabetes'],['高血亚','essential-hypertension'],
 ['呼吸科 肺炎','cap-pneumonia'],['肺言','cap-pneumonia'],['阑尾严','appendicitis'],['COPD','copd'],['ＣｏＰＤ','copd'],
 ['慢 阻 肺','copd'],['mzf','copd'],['gxy','essential-hypertension'],['TNb','type2-diabetes'],
 ['阑炎尾','appendicitis'],['慢阻阻肺','copd'],['DVT','lower-limb-dvt'],['糖尿病酮症酸中毒','dka-recovery']
]){
 const found=home(q);
 assert.equal(found[0],id,q+' expected '+id+' first, got '+found);
 assert.deepEqual([...found].sort(),[...list(q)].sort(),q+' differs between pages')
}
// The catalog and home picker must both understand clinical department names,
// without broadening two-character codes or matching partial pinyin.
for(const search of [home,list]){
 for(const [query,dept] of [
  ['guke','骨科'],['ＧＵ ＫＥ','骨科'],['jibenwaike','普通外科'],['putongwaike','普通外科'],
  ['ganwaike','肝胆胰外科'],['gandanyiwaike','肝胆胰外科'],['erke','儿科'],['fuke','妇科'],
  ['huxiyuweizhongzhengyixueke','呼吸与危重症医学科'],['mazuiyuweishuqiyixueke','麻醉与围术期医学科']
 ]){
  const expected=cases.filter(c=>query==='jibenwaike'?
   ((!c.catalogGroup||c.catalogGroup.category==='外科')&&(['普通外科','胃肠外科','结直肠外科','甲状腺外科'].includes(c.catalogGroup?.section||c.dept)||
     (c.id==='laparoscopic-cholecystectomy'&&(c.catalogGroup?.section||c.dept)==='肝胆胰外科'))):c.dept===dept).map(c=>c.id);
  if(query==='jibenwaike'){
   assert.deepEqual([...search(query)].sort(),[...expected].sort());
   assert.deepEqual([...search('基本外科')].sort(),[...expected].sort());
   continue
  }
  assert.deepEqual([...search(query)],expected,query+' must return exactly that specialty in catalog order');
 }
 assert.ok(search('guke 骨折').includes('hip-fracture'));
 assert(!search('guk').includes('hip-fracture'));
 assert.ok(search('冠心病').includes('multivessel-cad'));
 assert.ok(search('冠心病').includes('stable-angina'));
 assert.ok(!search('高血压').includes('type2-diabetes'));
 assert.ok(!search('糖尿病').includes('essential-hypertension'));
 assert.ok(!search('胃炎').includes('pediatric-gastroenteritis'));
 assert.ok(!search('胃溃疡').includes('aphthae'));
 assert.ok(!search('胰腺癌').includes('acute-pancreatitis'));
 assert.ok(!search('高血脂').includes('essential-hypertension'));
 assert.ok(!search('a').includes('appendicitis'));
 assert.equal(search('！').length,0);
 assert.equal(search('太空旅行').length,0);
 assert.equal(search('').length,templates.size)
}
context.localArchive.list=()=>[['private',{p:{title:'本地标题',department:'内科'},sessions:[{included:true,id:'s',title:'问诊甲',text:'不检索对话原文'}]}]];
context.ratingKey=(id,sid)=>id+sid;
assert.equal(context.welcomeMatches(true,'不检索对话原文').length,0);
assert.equal(context.welcomeMatches(true,'问诊甲').length,1);
console.log('Search passed with '+templates.size+' published case definitions.');
