// 审核提问归属和引文时态，不生成回答、引文或病历。输入为已通过来源校验的模型行。
function checkOralEvidence(c,m,turns){
 const out={...m,q:[...m.q],a:[...m.a]};
 const key=c.id;
 if(c.source!=='patient'||!['texture','color','sput','freq','drug'].includes(key)||m.subject!=='self'||
    !['ok','partial'].includes(m.state)||!m.quote.trim()||!m.a.length)return out;
 const proof=turns.filter(t=>m.a.includes(t.id)&&t.role==='患者'&&t.a.includes(m.quote));
 if(!proof.length)return out;
 function note(audit){
  return Object.assign(out,{rawAsk:m.ask,rawQ:[...m.q],rawState:m.state,rawValue:m.value,audit})
 }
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
