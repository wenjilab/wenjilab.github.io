// Shared build-time and runtime case validation. A teaching template cannot contain sessions.
const APP_VERSION='3.9.4',LIST_VERSION='20261226',RULES_VERSION='clinical-20261229-r5';
const CASE_SPEC='aisp-case/1';
const KEY_OK=/^[a-z][a-z0-9_-]{0,62}$/,VER_OK=/^(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})$/;
const copyObj=x=>JSON.parse(JSON.stringify(x));
const caseFileName=x=>x.id+'--'+x.version+'.json';
function compareVersions(a,b){
 const left=a.split('.').map(Number),right=b.split('.').map(Number);
 return (left[0]-right[0])||(left[1]-right[1])||(left[2]-right[2]);
}
function templateKey(d){return d?.id+'@'+d?.version}
function sameVersion(a,b){return !!a&&!!b&&templateKey(a)===templateKey(b)}
function sameTemplate(a,b){return sameVersion(a,b)&&(a===b||stableText(a)===stableText(b))}
// Only the published catalogue can establish a byline. Imported local previews
// can contain the same ID and version, so also compare the entire template.
const publisherLabels=Object.freeze({'10000':'管理员','10001':'HF'});
const publishedVersions=new Map();
function rememberPublished(cases){
 for(const d of cases)publishedVersions.set(templateKey(d),d)
}
function publisherName(d){
 const original=d&&publishedVersions.get(templateKey(d));
 if(!sameTemplate(original,d))return '未发布';
 // The original teaching library predates account IDs. Do not mutate old
 // templates or frozen copies merely to display their historical byline.
 return publisherLabels[original.publisher??'10000']||'未发布'
}
function stableText(obj){
 if(Array.isArray(obj))return '['+obj.map(stableText).join(',')+']';
 if(obj&&typeof obj==='object')return '{'+Object.keys(obj).sort().map(k=>JSON.stringify(k)+':'+stableText(obj[k])).join(',')+'}';
 return JSON.stringify(obj);
}
// Both exported private plans and signed templates use the same teaching settings.
function teachingSettings(t){
 if(t===undefined)return {mode:'exam',level:'custom'};
 if(!t||typeof t!=='object'||Array.isArray(t)||Object.keys(t).sort().join(',')!=='level,mode'||
    !['exam','practice'].includes(t.mode)||!['basic','standard','advanced','custom'].includes(t.level))
  throw Error('问诊模式或病例难度无效。');
 return {mode:t.mode,level:t.level}
}
function validateCase(x){
 const check=(a,msg)=>{if(!a)throw Error(msg)};
 const plain=z=>!!z&&typeof z==='object'&&!Array.isArray(z);
 const allow=(obj,keys)=>{check(plain(obj),'病例内容须为 JSON 对象。');for(const k of Object.keys(obj))check(keys.includes(k),'病例含非模板字段「'+k.slice(0,32)+'」，请重新导出标准病例。')};
 const txt=(s,len=2000,blank=false)=>typeof s==='string'&&(blank||s.trim())&&s.length<=len&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s);
 check(x?.schema===CASE_SPEC,'请选择“导出标准病例”生成的文件，个人方案或问诊记录不能进入共享病例库。');
 allow(x,['schema','id','version','kind','sort','dept','dx','chiefs','openings','reporter','items','refs','basis','config','change','profile','aliases','retired','publisher','receipt','catalogGroup']);
 if(x.catalogGroup!==undefined){
  allow(x.catalogGroup,['category','section']);
  for(const s of [x.catalogGroup.category,x.catalogGroup.section]){
   check(txt(s,32)&&s===s.trim()&&!/[\r\n\t]/.test(s)&&!['全部','已收藏'].includes(s),'请核对分组名称。')
  }
 }
 if(x.publisher!==undefined||x.receipt!==undefined){
  check(typeof x.publisher==='string'&&Object.hasOwn(publisherLabels,x.publisher),'无法识别病例的发布者。');
  check(typeof x.receipt==='string'&&/^[a-f0-9]{64}$/.test(x.receipt),'病例署名凭据格式无效。')
 }
 check(x.retired===undefined||x.retired===true&&x.id!=='copd','无效的下架标记。');
 if(x.profile!==undefined){
  const p=x.profile;
  allow(p,['min','max','unit','sex','job']);
  check(['岁','月','天'].includes(p.unit)&&['男','女','不限'].includes(p.sex),'一般信息的年龄单位或性别无效。');
  check(Number.isSafeInteger(p.min)&&Number.isSafeInteger(p.max)&&p.min>=0&&p.max>=p.min,'一般信息的年龄范围须为非负整数，且上限不低于下限。');
  check(p.job===undefined||txt(p.job,100),'一般信息的职业无效。');
 }
 check(x.aliases===undefined||(Array.isArray(x.aliases)&&x.aliases.every(v=>txt(v,100))),'病例别名须为非空短文本组成的数组。');
 check(txt(x.id,63)&&KEY_OK.test(x.id)&&!x.id.includes('--')&&!['example','constructor','prototype'].includes(x.id),'编号以小写字母开头，仅用小写字母、数字、单个连字符或下划线。');
 check(txt(x.version,20)&&VER_OK.test(x.version),'版本号须为三段数字，例如 1.0.1。');
 check(['copd','custom'].includes(x.kind)&&(x.id!=='copd'||x.kind==='copd'),'病例类型与编号不符。');
 check(Number.isInteger(x.sort)&&x.sort>=0&&x.sort<=1000000,'排序值无效。');
 check(txt(x.dept,80)&&txt(x.dx,100)&&x.dept===x.dept.trim()&&x.dx===x.dx.trim(),'请填写专科与病例名称。');
 check(txt(x.basis,3000,true)&&(x.change===undefined||txt(x.change,300,true)),'病例说明或修订说明格式错误。');
 check(x.reporter===undefined||['patient','family'].includes(x.reporter),'仅支持患者或家属口述。');
 check(Array.isArray(x.chiefs)&&x.chiefs.length>=1&&x.chiefs.length<=20&&x.chiefs.every(v=>txt(v,200)&&v===v.trim())&&new Set(x.chiefs).size===x.chiefs.length,'主诉为空、重复或过长。');
 check(Array.isArray(x.openings)&&x.openings.length===x.chiefs.length&&x.openings.every(v=>txt(v)),'主诉与开场白应逐一对应。');
 check(Array.isArray(x.refs)&&x.refs.length<=40,'来源字段无效。');
 for(const r of x.refs){
  check(Array.isArray(r)&&r.length===3&&r.every(v=>txt(v,2048))&&/^https:\/\//i.test(r[2]),'只支持 HTTPS 格式的来源链接。');
  const url=new URL(r[2]);check(!url.username&&!url.password&&url.protocol==='https:','来源链接无效。')
 }
 const basics=new Set(CATALOG.basics.map(r=>r.code)),seen=new Set();
 check(Array.isArray(x.items)&&x.items.length<=basics.size,'清单格式错误。');
 for(const i of x.items){
  check(Array.isArray(i)&&[4,5].includes(i.length)&&basics.has(i[0])&&!seen.has(i[0])&&txt(i[1],250)&&['症状','病史','资料'].includes(i[2])&&txt(i[3],2000,true)&&(i.length===4||['patient','family','document'].includes(i[4])),'清单项格式异常，或有重复编号。');seen.add(i[0])
 }
 if(x.config!==undefined){
  const c=x.config;allow(c,['entries','audience','custom','title','lists','teaching']);
  teachingSettings(c.teaching);
  check(txt(c.title,100)&&['本科护生','规培护士'].includes(c.audience)&&plain(c.entries)&&plain(c.custom),'病例配置无效。');
  const known=new Set([...CATALOG.basics,...checklistExtensions(c.lists)].map(i=>i.id));
  if(x.kind==='copd'){known.delete('H03.05');for(const f of CATALOG.facets){known.delete(f.code);known.add(f.id)}}
  const modes=['closed','opening','broad','direct','follow','document','family'];
  const textKeys=['value','note','when','cue','minimum'];
  for(const [id,row] of Object.entries(c.entries)){
   check(known.has(id),'无法识别的考点 '+id);
   allow(row,['exam','mode','source','row','restoreExam','restoreMode','lastMode',...textKeys]);
   for(const [k,v] of Object.entries(row)){
    if(textKeys.includes(k))check(txt(v,2000,true),'病例事实或判读要求过长。');
    else if(k==='exam'||k==='restoreExam')check(typeof v==='boolean','考点勾选类型错误。');
    else if(k==='source')check(['patient','family','document'].includes(v),'资料来源无效。');
    else if(k==='row')check(CATALOG.forms.some(f=>f.id===v),'病历栏目无效。');
    else check(modes.includes(v),'披露时机无效。');
   }
  }
  for(const [k,v] of Object.entries(c.custom)){
   allow(v,['name','ask']);check(known.has(k)&&txt(v.name,90,true)&&txt(v.ask,2000,true),'自定义考点或问法无效。')
  }
  check(Object.values(c.entries).some(e=>e.exam===true),'请至少选择一个考点后再导出。')
 }else check(x.items.length>0,'病例缺少考点。');
 return x;
}
function checkedCases(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error('目录中没有可用病例。');
 const found=new Set();
 for(const v of rows){
  validateCase(v);
  if(found.has(v.id))throw Error('目录中出现重复的病例编号。');
  found.add(v.id);
 }
 return rows;
}
checkedCases(CATALOG.cases);
rememberPublished([DEMO_TEMPLATE,...LIBRARY_SEED.cases]);
