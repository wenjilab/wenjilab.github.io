// 审核提问归属和引文时态，不生成回答、引文或病历。输入为已通过来源校验的模型行。
function checkOralEvidence(c,m,turns){
 const out={...m,q:[...m.q],a:[...m.a]};
 const key=c.id;
 if(!['patient','family'].includes(c.source)||m.subject!=='self'||
    !['ok','partial'].includes(m.state)||!m.quote.trim()||!m.a.length)return out;
 const role=c.source==='patient'?'患者':'家属';
 const cited=turns.filter(t=>m.a.includes(t.id)&&t.role===role);
 const proof=cited.filter(t=>t.a.includes(m.quote));
 if(!proof.length)return out; // 缺失引文及来源错误由上游验证器处理。
 function note(audit){
  return Object.assign(out,{rawAsk:m.ask,rawQ:[...m.q],rawState:m.state,rawValue:m.value,audit})
 }
 function hold(reason){out.state='conflict';out.value='';return note(reason)}
 // 即便摘录字面一致，也不能把“没开过刀”截成“开过刀”。
 // 同一字符串可能出现两次，只在所有匹配处均截去否定词时拦截。
 const quote=m.quote.trim();
 function everyOccurrence(test){
  return proof.every(t=>{
   for(let at=t.a.indexOf(quote);at>=0;at=t.a.indexOf(quote,at+1)){
    if(!test(t.a,at))return false
   }
   return true
  })
 }
 if(everyOccurrence((text,at)=>/(?:没有|从未|不曾|并无|不会|不能|不再|否认|没|无|未|不)\s*$/.test(text.slice(Math.max(0,at-8),at))))
  return hold('引文截去了紧邻的否定词，不能据此记录为肯定回答。');
 // 带标记的引导通常已在导入时删除。防止未带标记的示范问句进入单轮或多轮病历。
 if(cited.some(t=>/[【\[]练习提示[】\]：:]|(?:可以|试着|试试)这样问\s*[:：]\s*[“‘"「]?.{1,150}[?？]/.test(t.a)))
  return hold('回答中含练习示范问句，请核对患者实际陈述。');
 // 同一份问诊可以同时包含当前嗓音和对术后的担心，二者必须分别取证。
 if(/(?:术前|当前|目前).{0,5}(?:声音|嗓音|发声|声嘶)/.test(c.name)&&
    everyOccurrence((text,at)=>{
     const prefix=text.slice(0,at).split(/[。！？；!?;]/).pop();
     const scope=prefix+quote;
     const worry=/担心|害怕|最怕|就怕|生怕|怕.{0,6}(?:手术|开刀|术后)|万一|会不会/;
     const future=/术后|术以后|术之后|开完刀|开刀后|以后|将来/;
     const actual=(prefix.split(/[，,]/).pop()+quote).split(/[，,。！？；!?;]/).some(part=>
      !worry.test(part)&&!future.test(part)&&/现在|目前|眼下|术前|这几天|最近|一直|跟平时|和平时|没变哑|没有变哑/.test(part));
     return worry.test(scope)&&future.test(scope)&&!actual
    }))return hold('引用的是对术后变化的担心，不能作为术前声音基线。');
 // A broad invitation to tell the story is not a question about the
 // location of a lump. Keep the evidence and fix only the attribution.
 if(/肿块位置|肿物位置|包块位置|肿块的侧别和位置/.test(c.name)&&
    ['direct','follow'].includes(m.ask)&&m.q.length){
  const broad=/怎么.*(?:住进|住院|来医院|来了|入院|来看|就诊)|为什么.*(?:住院|来看|就诊|入院)|(?:住院|就诊|入院).{0,5}(?:原因|怎么回事)|哪里不舒服|哪儿不舒服|什么情况.*住院|主要.*不舒服/;
  const location=/位置|部位|一边|哪边|左|右|偏|领口|衣领|具体在|指一下|正中|脖子|颈部|包块|肿块|疙瘩/;
  const qs=m.q.map(id=>turns.find(t=>t.id===id)?.q||'');
  if(qs.every(q=>broad.test(q)&&!location.test(q))&&m.a.some(n=>m.q.includes(n))&&
    !turns.some(t=>location.test(t.q)&&/位置|部位|哪一?边|左|右|偏|领口|衣领|指一下|正中|哪[里儿]|在哪/.test(t.q))){
   out.ask='volunteer';out.q=[];out.adjustAttribution=true;
   return note('所引问句只涉及就诊原因，位置由回答者主动提及。')
  }
 }
 if(c.source!=='patient'||!['texture','color','sput','freq','drug'].includes(key))return out;
 if(key==='drug'){
  // 只放行原考点已明确覆盖的实用类别。保留原值，不从另一轮补药名。
  if(c.name!=='吸入药及装置'||c.minimum!=='药物或装置、实际使用频次分别记录；取决于病例允许的资料来源。')return out;
  const type=/(?:长效|短效|急用|急救|缓解)(?:的)?(?:吸入药|吸入剂|吸入器|喷雾)|干粉吸入器|定量气雾剂/;
  const use=proof.some(t=>/(?:每天|平时|正在|我|一直|在|经常|早晚)(?:都)?(?:用|使用|吸了|喷了)|用过|用的是|服用/.test(t.a)&&
   !/(?:不|没|没有|未|停|打算|准备)(?:在|再|有|敢)?(?:用|吸|喷)|医生让|医嘱|好像|可能/.test(t.a));
  if(m.state==='partial'&&m.value.trim()&&use&&type.test(m.quote)&&/名字|药名|商品名|名称|品牌/.test(m.why)&&
      !/剂量|不明类别|未确认使用|矛盾|不确定是否/.test(m.why)){
   out.state='ok';
   return note('原话已说明使用的吸入药类别或装置。本项不要求商品名，用药频次另核。')
  }
  return out
 }
 if(key==='freq'){
  if(c.name!=='日常吸入频次')return out;
  const packages=/[零一二两三四五六七八九十半0-9]+\s*[支盒瓶]/;
  const frequency=/[零一二两三四五六七八九十0-9]+\s*(?:次|回)|早晚各|早上.{0,8}晚上/;
  const missed=/忘|漏|少用|没用|未用/;
  const parts=m.quote.split(/[，,。；;]/);
  if((m.state==='ok'||partsOfFrequency(m.value))&&(packages.test(m.quote)||missed.test(m.quote))&&
     !parts.some(s=>frequency.test(s)&&!missed.test(s))){
   out.state='conflict';out.value='';
   return note('包装数量和漏用次数不能作为每天吸入次数，请核对实际用药频次。')
  }
  return out
  function partsOfFrequency(value){
   return /(?:每日|每天|一天|一日|日用|日吸)[^，,。；;]{0,6}[零一二两三四五六七八九十0-9]+\s*(?:次|回)|次\s*[/／]\s*[日天]/.test(value)||
    value.split(/[，,。；;（(]/).some(s=>frequency.test(s)&&!missed.test(s))
  }
 }
 if(c.name&&!/痰|稀稠|黏稠/.test(c.name))return out;
 const prior=/原来|平时|以前|之前|从前|平常|过去|既往|以往/;
 const recent=/现在|目前|这次|最近|眼下|如今|近几天|这[一二两三四五几0-9]天/;
 const transition=/(?:由|从)?[白黄绿红黑](?:色|痰)?(?:转为?|变成?|到)了?[白黄绿红黑]|(?:变成|转为|变|转)[黄白绿红黑]/;
 const color=/颜色|什么色|啥色|痰色|黄|绿|红色|白色|黑色|铁锈色|透明|[白黑红](?:痰|的|吗|了|还是|[，。？]|$)/;
 const texture=/黏|粘|稠|稀|性状|质地|水样|像水|清水样/;
 const sput=/有没有(?:咳|吐|咯)?痰|有无(?:咳|吐|咯)?痰|咳不咳痰|有痰(?:吗|么|没有|对吗|[？?])|(?:咳|吐|咯)痰(?:吗|么|没有|[？?])|有痰还是|干咳还是/;
 const confirm=/核对|确认|您刚才|刚才您|你刚说|您说|我听到|对不对|是吗|对吗|没错吧|是不是这样/;
 const boundary=/[，,。；;？?!！]/;
 // 同一问答可以同时涉及既往和当前。时间修饰语须与颜色在同一分句，
 // 如“平时是白的，这几天又黏又稠”只包含既往颜色。
 function currentClauses(text,re){
  let old=false;
  return text.split(boundary).some(part=>{
   if(prior.test(part))old=true;
   if(recent.test(part))old=false;
   if(re===color&&transition.test(part))return true;
   return !old&&re.test(part)
  })
 }
 const probe={texture,color,sput}[key],refs=new Set(m.q),targeted=[];
 let lastTopic=-2,ambiguous=false;
 for(const [i,t] of turns.entries()){
  if(t.role!=='患者')continue;
  const q=t.q,mentioned=/痰/.test(q);
  // 省略“痰”的追问只在紧邻相关话轮或模型明确引用且回答涉及该项时承接。
  const shorthand=lastTopic===i-1||refs.has(t.id)&&m.a.includes(t.id);
  const onTopic=mentioned||shorthand&&!/小便|尿|大便|粪|鼻涕|鼻液|皮肤|衣服|纸巾|呕吐物|痰杯/.test(q);
  if(onTopic&&currentClauses(q,probe)){
   targeted.push({id:t.id,check:confirm.test(q)})
  }else if(refs.has(t.id)&&!prior.test(q)&&!/最难受|不舒服|主诉|症状|什么问题|怎么了|什么时候开始/.test(q)&&
           !/痰|颜色|性状|稠|黏|咳|量|稀/.test(q)){
   ambiguous=true
  }
  if((mentioned||/痰/.test(t.a))&&!/痰杯|痰盂/.test(q))lastTopic=i
 }
 const audit=[];
 if(key==='color'&&proof.length&&proof.every(t=>prior.test(t.a)&&!currentClauses(t.a,color))){
  out.state='conflict';out.value='';
  audit.push('模型引文所在回答只提到既往痰色，不能据此认定当前痰色。')
 }
 const q=targeted.map(x=>x.id);
 if(q.length){
  // 只有复述核实或先披露后追问时才统一标作 follow。保留最早的直接追问。
  const first=targeted[0],previous=m.a.some(n=>n<first.id);
  out.ask=first.check||previous?'follow':'direct';
  out.q=q
 }else if(!ambiguous){
  out.ask=out.state==='conflict'?'none':'volunteer';out.q=[]
 }else{
  audit.push('未能核实模型标注的提问对象，请按原话复核。')
 }
 if(out.ask!==m.ask||out.q.join(',')!==m.q.join(',')){
  const name={texture:'痰液性状',color:'当前痰色',sput:'有无咳痰'}[key];
  audit.push(q.length?'针对'+name+'的'+(out.ask==='follow'?'追问或核实':'提问')+'见第 '+q.join('、')+' 轮。':
   '未见针对'+name+'的明确提问。'+(out.ask==='volunteer'?'患者在回答中主动提及。':''))
 }
 return audit.length?note(audit.join('')):out
}
