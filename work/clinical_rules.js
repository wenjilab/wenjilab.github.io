// Each rule is scoped to one version of a teaching case and one question.
// [question intent, reply topic, ...minimum criteria]. No reference answers.
const clinicalRules=new Map();
function registerClinical(batch){
 for(const [key,items] of Object.entries(batch)){
  if(clinicalRules.has(key))throw Error('重复的专科规则 '+key);
  clinicalRules.set(key,items)
 }
}
function clinicalTemplate(plan){
 const d=Studio.definition(plan);
 return plan.kind!=='copd'&&d?.profile&&!d.config&&!plan.importedChart?d:null
}
function clinicalBank(d){
 return d?.version==='1.1.0'?clinicalRules.get(d.id):null
}
function clinicalFormRow(d,id,fallback){
 if(d?.profile&&id==='A04.02')return 7;
 if(d?.id==='cirrhosis_ascites'&&id==='G02.01')return 10;
 if(d?.id==='depression'&&id==='K04.03')return 38;
 if(/^H01\.0[12]$/.test(id)&&clinicalBank(d))return 26;
 return fallback
}
function reviewHint(plan){
 if(plan.kind==='copd')return '慢阻肺部分考点支持自动判读，请核对原话。';
 const d=clinicalTemplate(plan);
 if(!d)return '带清单编号的提问可按编号定位。请依据原话逐项复核。';
 return (clinicalBank(d)?'一般资料和本病例的专科考点':'一般资料')+'可按问答原文判读。未识别或有疑问的内容请逐项复核。'
}
function clinicalReply(a){
 return a.length<=300&&substantiveReply(a)&&!/[?？]|拒绝回答|不愿意说|不方便说|无法作答|无可奉告|不知道怎么回答/.test(a)&&
 !/^(?:[好是对行有无呢的啊嗯哦]|可以|好的|谢谢|不清楚|说不清|记不清|知道了|不晓得|没听懂|没听清|不明白|没回答|没说|我|这个|不太清楚|不是很确定|没有听清楚您的问题|想不起来|不太记得|无法回答|没有印象|不记得|不详|不太确定|没法说|不好说|[。！!，,、.\s])+$/.test(a)
}
// Return only a literal substring of the speaker's reply. Profiles provided by
// a caregiver must refer to the patient, not the caregiver's own identity.
function clinicalProfile(code,t){
 const {a,q,role}=t,family=role==='家属';
 const text=a.trim().replace(/[。！!，,\s]+$/,'');
 if(!clinicalReply(a)||/好像|可能|记不|说不准|不清楚|不知道|不确定|忘了|不想说|不记得|大概|不太清楚/.test(text))return '';
 if(family&&/^我(?:叫|是|今年|住在|自己|本人)/.test(text)&&!/^A04|A03\.05/.test(code))return '';
 let m;
 switch(code){
  case 'A01.01':
   if(!/名字|姓名|称呼|叫什么|怎么叫/.test(q)||/联系|病史|家属|药|代述|医生|护士|症状|诊断|亲属|父亲|母亲|丈夫|妻子/.test(q))break;
   m=text.match(/^(?:(?:我|他|她|患者|宝宝|孩子|病人|小孩)?(?:就?叫|叫做|是|的?名字是|姓名是|姓))?([\u4e00-\u9fff]{2,4})$/);
   if(m&&/没有|什么|好了|吃饭|喝水|可以|谢谢|保密|随便|拒绝|正常|忘了|不知道|叫|是|姓名|名字|不|家属|患者|病人|孩子|妈妈|爸爸|本人|儿子|女儿|爱人|老伴|岁|先生|女士|同学|老师|阿姨|叔叔|大爷/.test(m[1]))m=null;
   break;
  case 'A01.02':
   if(/性别|男孩|女孩|男.*女|女.*男/.test(q))m=text.match(/^(?:我|他|她|孩子|宝宝|性别|是|个)*([男女])(?:性|孩[子儿]?|的|生)?$/);break;
  case 'A01.03':
   if(/多大|几岁|年龄|年纪|高寿|出生多久|出生几天/.test(q)&&!/联系|家属|代述|发病|开始|多久前|肿块|伤口/.test(q))
    m=text.match(/^(?:我|他|她|孩子|宝宝|今年|现在|刚|出生|已经|年满|满|有|是|年龄)*((?:[零〇一二两三四五六七八九十百半\d]+(?:周?岁半?|个?月龄?|天|日龄|小时)){1,3})(?:了)?$/);
   if(m&&parseInt(m[1])>130&&/岁/.test(m[1]))m=null;
   break;
  case 'A03.02':
   if(/婚姻|结婚|婚否|婚配|婚恋|已婚/.test(q))m=text.match(/^(?:我|现在|目前|已经|还是|是)*((?:没(?:有)?结婚|未婚|已婚|结婚|离婚|离异|丧偶|再婚|单身)(?:了|的)?)$/);
   break;
  case 'A03.01':
   if(/幼儿园|入园|上学|职业/.test(q)&&/^(?:还没有入园|未入园|学龄前|未入学|还没上学|幼儿园小朋友)$/.test(text))return text;
   if(/职业|工作|上班|做什么的/.test(q)&&/^(?:我是|我做)?(?:行政文员|[\u4e00-\u9fff]{1,8}配粉工|文员|销售|设计师|程序员|建筑工人|快递员|外卖员)$/.test(text))return text;
   break;
  case 'A03.03':
   if(/教育|文化|学历/.test(q)&&/^(?:学龄前|未入学|幼儿园)$/.test(text))return text;
   break;
  case 'A04.01':
   if(!/病史|陈述|谁.*(?:提供|介绍|回答|讲述)|代述/.test(q))break;
   if(family)return /母亲|父亲|妈妈|爸爸|配偶|丈夫|妻子|女儿|儿子|姐姐|哥哥|弟弟|妹妹|家属|爷爷|奶奶|外婆|外公|照护者/.test(text)?text:'';
   if(/^(?:由|是)?我?(?:本人|自己)(?:来)?(?:说|讲|陈述|提供|回答)?的?(?:[，,]家属可以补充)?$/.test(text))return text;
   break;
  case 'A04.02':
   return family&&/为什么|原因|为何|怎么.*代述/.test(q)&&/太小|年幼|年纪小|不会说|说不清|无法|昏迷|不能|不便|失语|困难|意识|听不清/.test(text)?text:'';
 }
 if(m)return m[1];
 if(!['A01.04','A01.05','A03.01','A03.03','A03.04','A03.05','A04.01'].includes(code))return '';
 if(!profilePrompts[code].test(q))return '';
 const f=interviewFacts([{...t,role:'患者'}]).facts[code];
 return f?.status==='asked'&&a.includes(f.value)?f.value:''
}
const profilePrompts={
 'A01.04':/民族|什么族/,'A01.05':/出生地|哪.*出生|出生.*(?:地方|哪|何处)|生在何处/,
 'A03.01':/工作|职业|做什么的|上班|退休/,'A03.03':/学历|文化程度|读[过到]|毕业|上过.*学/,
 'A03.04':/现住|住址|住在|住哪|住什么地方|家在哪/,'A03.05':/联系|通知谁/,'A04.01':/病史|陈述/
};
function clinicalAssessment(plan,d,selected,turns,complete){
 const bank=clinicalBank(d),byId=new Map(),extras=[];
 const details=turns.filter(t=>!/(?:主要|这次|今天).{0,4}(?:哪里|哪儿|什么地方)(?:不舒服|不适|难受)|紧急联系人|病史.{0,8}(?:陈述|提供)|性别|民族|婚姻状况|文化程度|出生地|怎么称呼|叫什么名字/.test(t.q));
 const test=(rule,text,q)=>typeof rule==='function'?rule(text,q):rule.test(text);
 const target=(role,t)=>t.role===(role==='patient'?'患者':'家属');
 const rows=new Map(selected.map(c=>[c.id,c]));
 const chief=Studio.state(plan,'B01.01');
 const openings=turns.filter(t=>target(chief.source,t)&&clinicalReply(t.a)&&
  /主诉|主要.{0,8}(?:不舒服|不适|问题|症状|难受)|哪.{0,6}(?:不舒服|不适|难受)|怎么不舒服|为什么.{0,3}(?:来院|住院|就诊|来看病)|怎么了|最难受/.test(t.q)&&
  t.a.length>=4&&!/^(?:我)?(?:没什么|没有|无)(?:特别|明显)?(?:不适|不舒服|问题|症状)?[。！!]*$/.test(t.a));
 if(chief.mode!=='closed'&&chief.source!=='document'&&!rows.has(chief.id)&&new Set(openings.map(t=>t.a)).size===1){
  const t=openings[0];
  extras.push({id:'chief',code:chief.code,name:'主诉',row:9,source:chief.source,status:'ok',value:t.a,evidence:[t.id],turn:t,supplement:true})
 }
 // Multiple questions on the same topic may contradict one another. Keep all
 // associated turns available for review rather than taking the last reply.
 for(const c of selected){
  const {id,code,source}=c,rule=bank?.[code],profile=Object.hasOwn(profileFields,code);
  if(source==='document'||c.mode==='closed'||!c.value||(!profile&&!rule))continue;
  const entry=plan.entries[id]||{};
  if((entry.minimum||'')!==''||c.when!==(c.item.trigger||'')||c.cue!==(c.item.cue||'')||entry.name)continue;
  const relevant=[],hits=[];
  for(const t of profile?turns:details){
   if(!target(source,t))continue;
   if(profile){
    const value=clinicalProfile(code,t);
    if(value)hits.push({t,value,status:'ok'});
    continue
   }
   if(!test(rule[0],t.q,t.q))continue;
   relevant.push(t.id);
   if(!clinicalReply(t.a)||!test(rule[1],t.a,t.q))continue;
   if(/^(?:我)?(?:没有?|没能|没太|没怎么|没有完全|不太)(?:听清楚?|听懂|明白)(?:你|您|问题|刚才|说)|(?:能不能|可以|麻烦).{0,6}(?:再说|重复)一遍/.test(t.a))continue;
   if(source==='patient'&&/^(?:我(?:的)?|俺)?(?:爸爸?|妈妈?|老婆|老公|父亲|母亲|爱人|老伴|妻子|丈夫|儿子|女儿|姐姐|弟弟|哥哥|妹妹)(?!说|看|发现|告诉|觉得|提醒|帮)/.test(t.a)&&
    !/家族|亲属|家人|家里|伴侣|支持|照护|父母|同胞|遗传|谁|联系|爱人/.test(t.q+c.name))continue;
   const status=rule.slice(2).every(r=>test(r,t.a,t.q))?'ok':'partial';
   hits.push({t,value:t.a,status})
  }
  const answer=hits[0],evidence=hits.map(h=>h.t.id),context=uniq([...relevant,...evidence]);
  if(!hits.length){
   if(code==='A03.02'&&c.value==='不适用'&&d.reporter==='family'){
    byId.set(id,{status:'skip',reason:'此病例婚姻状况不适用。',context:[],evidence:[],value:''});continue
   }
   byId.set(id,{status:!complete&&!relevant.length?'skip':'review',value:'',context,evidence:[],
    reason:relevant.length?'定位到相关提问，未找到能够核实本项的回答。':complete?'未识别到来源相符的明确问答，请复核原文。':'片段未覆盖本项，暂不评价。'});continue
  }
  if(new Set(hits.map(h=>h.value)).size>1){
   byId.set(id,{status:'review',reason:'多轮回答不同，请合并核实后判定。',value:'',evidence:[],context});continue
  }
  byId.set(id,{status:answer.status,value:answer.value,context,evidence,spoken:true,
    reason:answer.status==='ok'?'提问和回答与本项要求相符，请核对原话。':'已取得部分信息，尚未满足完整要求。请核对并追问。'})
 }
 // A removed scoring item is not automatically an excluded record field.
 // Unscored, explicitly open profile fields still require a literal answer.
 for(const id of presetProfileIds(plan)){
  if(rows.has(id)||!plan.entries[id])continue;
  const c=Studio.state(plan,id);
  if(c.mode==='closed'||c.source==='document')continue;
  const answers=turns.filter(t=>target(c.source,t)).map(t=>({t,value:clinicalProfile(c.code,t)})).filter(x=>x.value);
  if(new Set(answers.map(x=>x.value)).size!==1)continue;
  const {t,value}=answers[0];
  extras.push({id,code:c.code,name:c.name,row:c.row,source:c.source,status:'ok',value,evidence:[t.id],turn:t,supplement:true,spoken:true})
 }
 return {byId,extras}
}
