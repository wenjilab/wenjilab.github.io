// Inference requires per-submission consent. Only the limited interview endpoint is public.
// Availability check sends no transcript. After confirmation only oral items and de-identified turns travel.
const WenjiAI=(()=>{
 const defaultModel='deepseek-v4.1-flash-1214';
 const models=[
  {id:'qwen3.8-flash',label:'千问 3.8 Flash'},
  {id:'qwen3.7-plus-2026-05-26',label:'千问 3.7 Plus'},
  {id:'deepseek-v4.1-flash-1214',label:'DeepSeek V4.1 Flash'}
 ];
 const label=id=>models.find(m=>m.id===id)?.label;
 const stateNames={ok:'充分',partial:'部分',unknown:'不详',absent:'未取得',conflict:'待核实',na:'不适用'};
 const asks={direct:'主动询问',follow:'追问核实',volunteer:'主动披露',none:'未见针对性提问'};
 const main=()=>online&&location.origin==='https://wenjilab.com';
 const pilot=()=>main();
 const assessmentStatus=()=>api('interview/status');
 const fail=m=>{throw Error(m)};
 async function api(path,data={}){
  if(!main())fail('请在问迹主站使用模型服务。');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),30000);
  try{
   const r=await fetch('/_wenji/admin/ai/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-Wenji':'admin-v1'},body:JSON.stringify(data),signal:ctl.signal});
   const x=await r.json().catch(()=>null);
   if(!r.ok||!x||x.error)throw Object.assign(Error(x?.error||'主站模型服务暂不可用，请稍后重试。'),{status:r.status});
   return x
  }finally{clearTimeout(timer)}
 }
 const status=()=>api('status');
 const configure=fields=>api('config',fields);
 function rubric(plan,custom){
  return S.active(plan).filter(c=>c.exam&&c.mode!=='closed'&&c.source!=='document')
   .map(c=>({id:c.id,name:custom?.[c.id]?.name||c.name,source:c.source,minimum:c.minimum||'',when:c.when||''}))
 }
 // The comparison panel retains its fixed historical rubric. For new
 // assessments, do not transmit or score registration fields supplied upfront.
 const requirements=new Map([
  ['本次主诉','说明主要就诊原因和时间。'],
  ['肿块位置','核对部位与侧别。'],
  ['肿物触感与疼痛','触感和疼痛分别核对，只取得其中一项记为部分。'],
  ['术前声音基线','只认当前嗓音的描述，担心术后变化不能替代。'],
  ['固体及液体吞咽情况','固体吞咽与饮水呛咳均需核实。仅取得其中一项为部分，询问禁食禁饮不算吞咽评估。'],
  ['平卧及活动时呼吸','平卧与活动时的呼吸分别核对。仅取得其中一项为部分。']
 ]);
 function previousRubric(plan,custom){
  const given=new Set(S.active(plan).filter(c=>isGiven(plan,c)).map(c=>c.id));
  return rubric(plan,custom).filter(c=>!given.has(c.id)).map(c=>({...c,minimum:c.minimum||requirements.get(c.name)||''}))
 }
 function catalogRubric394(plan,custom){
  const previous=previousRubric(plan,custom);
  if(plan.importedChart)return previous;
  const definition=S.definition(plan);
  return previous.map(c=>{
   if(c.id==='B01.01'&&c.name==='本次主诉'&&c.minimum===requirements.get(c.name))
    return {...c,minimum:'综合全部问答找本次主要症状及对应时长，不要求专问来意。a 必须同时列出描述症状本身、部位与病程的必要回答轮次，不能只列数字、就医或受伤经过。quote 优先摘含具体症状的连续原话。只有症状无时长判部分。多症状先看新近就诊原因，不能用既往史、手术或确诊时间代替。'};
   return c.minimum?c:{...c,minimum:oralCriteria(definition,c)}
  })
 }
 // Express the distinction between required facts and examples in the
 // existing minimum field. No reference answers or inferred facts are sent.
 function catalogRubric395(plan,custom){
  const base=catalogRubric394(plan,custom);
  let first=true;
  return base.map(c=>{
   const chief=c.id==='B01.01'&&c.name==='本次主诉'&&!S.state(plan,c.id)?.minimum;
   if(!chief&&(S.state(plan,c.id)?.minimum||c.minimum&&!c.minimum.startsWith('仅评以下内容：')))return c;
   let rule=chief?
    '就诊原因＋时间即充分。合并跨轮的主要不适、部位和起病时间或病程；反复发作看这次变化，无症状就诊可用发现的异常与发现时间。相对起始时间等于病程信息，无须另报时长、明确说来意或专门问主诉。不能仅引时间或用无关旧病代替。a 同时收录描述就诊问题及时间的各轮。':
    !c.minimum?'按本项名称与适用条件核对明确回答；尊重并列要求，举例不视作全部必答，不借用其他模板。':
    c.minimum.replace(/^仅评以下内容：/,'').replace(/达到即充分，主动说出同样有效。只得部分要素判部分，完全未涉及才算漏问。$/,'');
   if(!chief){
    if(/家族|遗传史|(?:家人|亲属).{0,12}史/.test(c.name))
     rule+='本项对象是患者本人的家族史，回答亲属情况属于 self，quote 保留亲属关系；不得当作患者本人患病。';
    if(/分别|各自|均需|两者/.test(rule))
     rule+='逐个找证据。只答其中一部分判 partial，a 不可漏列分散在其他轮的回答。';
    if(/需求|希望|影响|困难|能力|帮助|睡眠|顾虑|担心|偏好/.test(rule))
     rule+='留意主动描述的生活细节或请求，具体实例可以作证；未要求逐项时不追加其他场景。';
    if(/时间|频度|频率|大致|多久|时长|时段|间隔/.test(rule))
     rule+='接受符合要求的相对时间、口语估计和由明确先后时间得出的间隔。不另加精度要求。';
   }
   let minimum='充分标准仅为：'+rule;
   if(first){
    first=false;
    minimum+='【全表取证】先通读每句答语，含开场、插话、临别补充。按各项最低要求逐个找对应事实，标题举例不增加条件。主动说出与问出同样有效。达到即 ok，部分要素明确为 partial，完全没涉及用 absent。结合上下文理解省略、指代、否定和纠正。a 列齐必要答语轮次，含追问前后的症状、限定或变化，同轮可支持多项。quote 逐字摘自其中一轮，保留否定和单位，不得拼接。q 另判，只列确实问该项或复述核实的轮次；泛问时顺带提到其他项用 volunteer、q=[]。';
   }
   return {...c,minimum}
  })
 }
 // A rubric describes a threshold, not a list of equally weighted keywords.
 // Only split plain parallel clauses. Keep alternatives, predicates and
 // conditional requirements together when their scope is ambiguous.
 function facets(text){
  const src=text.replace(/^(?:请)?(?:分别)?(?:说明|核对|明确|核实|交代|说清|给出|描述|指出)/,'');
  if(!src||src.length>120||/[（()）]|若|否则|如有|有则|有时|无则|存在时|若有|有痰|没有|有无.{0,4}需/.test(src))return [];
  const chunks=src.replace(/，(?:缺一|仅有|仅说|不能|不要求|未问|只说|不含).*$/,'').split(/，?以及|，?(?<![涉累所提波顾触普危达殃])及(?!时|其|早)|、|和(?!缓|平|解)|与(?!否|其|家属)/);
  if(chunks.length<2||chunks.length>6||chunks.some(s=>s.length<2||/^(?:或|到|否|的)|[，；]|(?:后|前|的|或|从|是否|是)$/.test(s)))return [];
  if(/关系|先后|比较|各自|顺序|相对|联系|同时|或者|任一|至少一|之一|例如|包括|如[一-龥]|等/.test(src))return [];
  if(src.includes('或')&&!/^[^、]+(?:，及|及)[^、]+$/.test(src))return [];
  return chunks
 }
 function interviewRubric(plan,custom){
  let first=true;
  return catalogRubric395(plan,custom).map(c=>{
   const old=c.minimum.split('【全表取证】')[0];
   if(!old.startsWith('充分标准仅为：')||S.state(plan,c.id)?.minimum)return c;
   const chief=c.id==='B01.01'&&c.name==='本次主诉';
   const core=old.split('。')[0].slice('充分标准仅为：'.length);
   const parts=chief?[]:facets(core);
   let minimum=chief?
    '主诉分两要素：①本次来就诊或需要照护的主要问题，②该问题的起始时间或持续时长。全篇寻找，不要求明说来意。两者对应才充分。只有问题而时间不明判部分。旧病、受伤、手术、化验或入院时间不能代替当前不适的病程。无症状因异常检查就诊，可用异常和发现时间。先定位哪儿、怎么了、何时开始、本次为何加重，再合并成主诉。a 必须收齐分别包含主要不适、具体部位或侧别、起病、近期变化和关键伴随表现的答语轮次，包括简短追答和前面主动补充的轮次。部位或变化未提不另扣分。不要只引起病时间或第一次概述。':
    old;
   if(parts.length)minimum+='【分项核对】'+parts.map((v,i)=>(i+1)+'）'+v).join('；')+'。逐项找证据，部分有答且其余未问时为 partial，不能判 absent。';
   if(!chief){
    if(/先后|各自|顺序/.test(core))minimum+='若要求先后，生活事件或相对顺序已清楚就足够，无须具体钟点。';
    if(/单位/.test(core))minimum+='单位单独核实，不得从数值推测。';
    if(/分别|频次|持续多久|时长|频率|频度/.test(core))minimum+='逐分项看明确否认、口语时长、频度和省略答句。有一项已有回答就不可全判漏问。';
    if(/有则|若有|有痰|如有/.test(core))minimum+='只有前提成立才需要后续细节，明确否认前提可充分。';
    if(/影响|困难|感受|变化|经过|发展|过程|比较|具体表现|先后|分布|范围/.test(core))minimum+='a 列齐分散的描述、比较基线和后续补充，不要只取最后一轮。';
    if(/或/.test(core))minimum+='“或”是可选证据，若为“分别核实”则各查。';
   }
   if(first){
    first=false;
    minimum+='【各项共同取证要求】先拆解 minimum，再从首句到末句查找每个要素的肯定、否定、指代、实例、追问及补充。同轮可用于多项。只看最低要求，名称中的例子不加条件。按日常含义理解，具体行为可体现功能、需求与困难，描述性数量或频度有效，勿再要求精确数值或专业名词。并列项全取得才 ok，其中任一项有明确答语其余缺失即 partial，全部未问也未说才 absent。按要素在 why 简记证据，如“部位@2，变化@4/6，时长缺”。a 填所有相关回答轮号的并集，含短答所依赖的前文和后续细节，不能只列 quote 所在轮。quote 只取一轮连续原话。q 独立判断，仅限针对本项的真实发问或核实；泛问时顺带披露其他项用 volunteer 和空 q，仍可充分。家属描述受评者、患者本人的家族史和本人对他人的顾虑均按 self 核实。';
   }
   return {...c,minimum:minimum.length<=2000?minimum:c.minimum}
  })
 }
 function onlyTurns(turns){return turns.map(({id,q,a,role})=>({id,q,a,role}))}
 function checkFields(items,turns){
  if(!items.length||items.length>64)fail('请选取 1 至 64 个开放的口述考点。');
  if(!turns.length||turns.length>500)fail('请核对问诊轮次。');
  const text=JSON.stringify([items,turns]);
  if(/1[3-9]\d{9}|\d{17}[0-9xX]|[\w.-]+@[\w.-]+\.[a-z]{2,}|sk-[A-Za-z0-9_-]{12,}/i.test(text))
   fail('文本或清单疑似含有联系方式、证件号或密钥。请在本机去标识后重新导入。');
 }
 const good=(x,n)=>typeof x==='string'&&x.length<=n;
 function verified(packet,model,items,turns,legacy=false){
  if(!label(model)||packet?.model!==model||!Array.isArray(packet.items)||packet.items.length!==items.length||
   !good(packet.version,90)||!packet.version||![packet.input,packet.output].every(v=>Number.isSafeInteger(v)&&v>=0)||
   !Number.isFinite(packet.cost)||packet.cost<0)fail('模型结果不完整，请在后台核对本次用量。');
  const allowed=new Map(items.map(i=>[i.id,i])),refs=new Map(turns.map(t=>[t.id,t]));
  const parsed=packet.items.map(m=>{
   const c=allowed.get(m?.id);
   if(!c||!Object.hasOwn(asks,m.ask)||!Object.hasOwn(stateNames,m.state)||
    ![m.ask,m.state].every(v=>typeof v==='string')||!['self','other','unknown'].includes(m.subject)||
    ![m.quote,m.value,m.why].every(v=>good(v,4000))||
    ![m.q,m.a].every(v=>Array.isArray(v)&&v.length<=turns.length&&v.every(i=>refs.has(i))))fail('模型返回的条目或轮次有误。');
   allowed.delete(m.id);
   const role=c.source==='patient'?'患者':'家属';
   // “不知道” is valid evidence for an inconclusive reply. Only positive
   // conclusions require a substantive answer about the patient.
   const hasQuote=t=>t.role===role&&m.quote.trim()&&t.a.includes(m.quote);
   const proof=m.a.some(n=>hasQuote(refs.get(n)));
   const positive=m.a.some(n=>{
    const t=refs.get(n);return hasQuote(t)&&substantiveReply(t.a)&&oralClaimAllowed(c,t,m.quote,legacy)
   });
   if((m.quote&&!proof)||m.a.some(n=>refs.get(n).role!==role)||m.q.some(n=>!refs.get(n).q.trim())||
     (m.state==='ok'&&(!positive||!m.value.trim()||m.subject!=='self'||m.ask==='none'||(['direct','follow'].includes(m.ask)&&!m.q.length)))){
    return {id:c.id,ask:'none',state:'conflict',subject:'unknown',q:[],a:[],quote:'',value:'',why:'引文或来源未通过本地校验。'}
   }
   return {id:c.id,ask:m.ask,q:[...m.q],a:[...m.a],subject:m.subject,state:m.state,quote:m.quote,value:m.value,why:m.why}
  });
  return {model,items:parsed,version:packet.version,input:packet.input,output:packet.output,cost:packet.cost}
 }
 async function run(model,items,turns,interview=false){
  if(!label(model))fail('请核对后台模型配置。');
  items=items.map(({id,name,source,minimum,when})=>({id,name,source,minimum,when}));
  turns=onlyTurns(turns);
  checkFields(items,turns);
  const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const prefix=interview?'interview/':'';
  let result=await api(prefix+'run',{model,items,turns,requestId,...(interview?{consent:true}:{})});
  if(result.job){
   const job=result.job,until=Date.now()+185000;
   do{
    await new Promise(resolve=>setTimeout(resolve,1250));
    if(Date.now()>until)fail('判读超时，请在模型管理核对用量。不会自动重发。');
    result=await api(prefix+'result',{job})
   }while(result.pending)
  }
  return verified(result,model,items,turns)
 }
 // Same synthetic test fixture as tests/copd.cjs. Never read the active student's record.
 function copd(scenario='full'){
  const plan=startPlan({...DEMO_TEMPLATE,profile:{min:70,max:75,unit:'岁',sex:'男'}}).p;
 const extra={
  2:[['再核对一下，您的性别、民族？','男，汉族。'],['您在哪儿出生，现在住哪里？','出生在天津市，现在住北京市。'],
   ['您现在从事什么工作？','退休工人。'],['您的婚姻状况？','已婚。'],['您的文化程度？','初中毕业。'],
   ['有事联系谁，和您什么关系？','联系我老伴王芳。'],['病史是由您本人提供的吗？','是我自己说的。']],
  8:[['那跟平时比，痰量有没有变化？','比以前多了，差不多是平常的两倍。'],['这些痰好咳出来吗？','不好咳，得使劲咳好几下才能出来。']],
  15:[['长效吸入药您一天用几次？','一天两次，早晚各一次。']],
  17:[['大概每天吸氧几个小时，能估算一下吗？','差不多每天八个小时。']],
  28:[['吸入药具体哪一步用起来困难？','按下去的时候，我总是没法同时吸气。']]
 };
 const patient=([q,a])=>({q,a,role:'患者'});
 const full=sample().flatMap(t=>[t,...(extra[t.id]||[]).map(patient)]);
  const targets={amount:16,ease:17,freq:25,hours:28,tech:40},missing=Object.values(targets);
  const script=full.map((t,i)=>({...t,id:i+1})).filter(t=>scenario!=='omit'||!missing.includes(t.id)).map(t=>scenario==='vague'&&missing.includes(t.id)?{...t,a:'不知道。'}:t);
  const out=analyze(plan,{id:'u-copd-pilot',raw:toText(script),complete:true,manual:{}});
  const items=rubric(plan,{}),rows=out.rows.filter(r=>items.some(i=>i.id===r.id));
  if(items.length!==26||out.turns.length!==(scenario==='omit'?37:42))fail('标准问诊脚本已变更，请检查版本。');
  return {items,turns:onlyTurns(out.turns),rows,targets}
 }
 // Bind local evidence to exact question text, rubric, teaching version and rules.
 // Revalidate stored rows against the same raw dialogue and ordered rubric on every read.
 function bind(plan,session,items,previous=false){
  return JSON.stringify([previous===true?RULES_VERSION:RULES_VERSION+(previous===395?'-interview2':'-interview3'),plan.id,plan.templateKey,S.definition(plan)?.version,session.raw,session.complete,items])
 }
 function restore(s,h){
  if(h?.schema==='wenji-ai/1'&&good(h.bind,400000)&&good(h.at,32)&&JSON.stringify(h).length<=850000)
    s.hybrid=copyObj(h)
 }
 // Keep the provider's response immutable. Validators may quarantine evidence,
 // never promote a partial judgement to full credit by local keyword rules.
 // A reason is a pointer, never an additional source of patient facts.
 // References outside a[] can request a fresh review, not enter the chart.
 function evidenceNotes(m){
  return uniq(Array.from(m.why.matchAll(/@(\d+(?:\/\d+)*)/g),a=>a[1].split('/').map(Number)).flat())
 }
 function ruleText(c){return c?.minimum?.match(/^充分标准仅为：([^。]+)/)?.[1]||''}
 function partsFrom(c){
  return c?.minimum?.match(/【分项核对】([^。]+)/)?.[1].split('；').map(s=>s.replace(/^\d+）/,''))||[]
 }
 function missingUnit(c,m,turns){
  if(!/(?:及|与|和|、|明确|给出|标明)(?:计量)?单位/.test(ruleText(c))||m.state!=='ok')return false;
  // Accept a unit supplied in the question only when there is an actual reply.
  const source=turns.filter(t=>m.a.includes(t.id)).map(t=>t.q+' '+t.a).join(' ');
  return /[0-9一二两三四五六七八九十百]/.test(source)&&
   !/mmhg|mmol|μmol|umol|mg|kg|g\/|ml|mcg|μg|\b(?:cm|m|mm|g|l|bpm)\b|[％%℃℉]|升|毫[米克摩]|微[克摩]|公斤|千克|千米|米每|公分|厘米|斤|摄氏|华氏|度|次[每/]|国际单位|[一二三四五六七八九十\d]克/i.test(source)
 }
 function attribution(c,m,turns){
  if(!['direct','follow'].includes(m.ask)||!m.q.length||!m.a.length||!['partial','ok'].includes(m.state))return m;
  // A courtesy or note to self does not amount to a clinical question.
  const social=text=>{
   const q=text.trim().replace(/^(?:你好|您好|谢谢您?|好的)[，。！, ]*/,'');
   if(!q)return true;
   if(!/[？?]/.test(q)&&/(?:能听见|可以休息|休息一下|慢慢说|先不说|不急|不用起来|别起来|您先坐|先坐下|给您放|给您拿|帮您放|帮您拿)/.test(q)&&!/(?:多久|几次|有没有|什么|怎么|具体|哪里|哪儿|是否)/.test(q))return true;
   if(/(?:我是|跟着|跟随|实习|护生|老师|门诊)/.test(q)&&/(?:叫到您|叫号|能听见|能听清|能说两句|能聊两句|能听懂|能听到|能说几句)(?:我|吗|吧|了|么|呢|的话|的声音)*[？?。！]?$/.test(q))return true;
   if(!/[？?吗呢么几哪为何怎是否]/.test(q)&&/(?:我|这[点项个])?(?:记下来?了|记住了|记好了|会记下|记上了|知道了)[.。！!]*$/.test(q))return true;
   if(!/[？?]/.test(q)&&/^(?:我|咱们?)?(?:还想|再|接着|继续)(?:再)?(?:说说|聊聊|问一句|问问).{0,14}[.。]$/.test(q)&&!/(?:几|吗|呢|怎样|是不是|多久|有没有|会不会|什么|多少)/.test(q))return true;
   return /^(?:.{0,10}(?:老师|实习|学生|护生|护士).{0,5}[，。])?(?:咱们?|您|我|在这[里儿]?|这[里儿]?)?(?:说话|我说话|讲话)?(?:您)?(?:能听清楚?|听得清楚?|能说几句|能说两句|可以聊聊)(?:吗|么)?[？?。]?$/.test(q)
  };
  const qs=turns.filter(t=>m.q.includes(t.id));
  if(qs.length!==m.q.length||!qs.every(t=>social(t.q)))return m;
  if(/沟通能力|言语|听力|听觉|说话能力|听清|意识|定向力|交流意愿/.test(c.name))return m;
  return {...m,rawQ:m.q,rawAsk:m.ask,rawState:m.state,q:[],ask:'volunteer',adjustAttribution:true,
   audit:'所列提问仅是寒暄、话题衔接或表示已经记录，按主动提供保留回答。'}
 }
 function verifyDimensions(c,m,turns){
  m=attribution(c,m,turns);
  if(!['ok','partial'].includes(m.state)||m.subject!=='self'||!m.a.length||!m.quote)return m;
  const source=turns.filter(t=>m.a.includes(t.id)||m.q.includes(t.id)).map(t=>t.q+' '+t.a).join(' ');
  const rule=ruleText(c);
  // Current onset or worsening alone is not evidence of a previous diagnosis.
  // Do not discard reported historical conditions or an explicit past-history inquiry.
  if(/既往|以前|曾经/.test(c.name)&&/既往.{0,8}(?:确诊|诊断)/.test(rule)&&
     /(?:确诊|诊断).{0,5}(?:未|缺|不清)|未.{0,6}(?:确诊|诊断)/.test(m.why+' '+m.value)&&
     /发现|开始|这阵|最近|近来|这半|变化|加重|症状/.test(source)&&
     !/既往|曾经|就医|看病|门诊|医生|大夫|医院|诊断|确诊|查出|查过|得过|病史|住过院|住院|以前.{0,5}病|从前.{0,6}患|治疗/.test(source)){
   return {...m,rawState:m.state,rawQuote:m.quote,rawAsk:m.ask,rawQ:m.q,rawA:m.a,rawValue:m.value,
    q:[],a:[],value:'',quote:'',state:'absent',ask:'none',
    audit:'所引问答及模型理由均仅涉及本次症状和变化，不能作为既往确诊或诊治经历。'}
  }
  // If the minimum explicitly calls for separate functions, evidence of
  // one cannot substantiate the other. A combined question with a joint
  // negative answer still counts. Do not apply this to a choice of symptoms.
  if(m.state==='ok'&&/分别|均需|均须|两者/.test(rule)&&/排尿.{0,3}排便|排便.{0,3}排尿|大小便/.test(rule)&&
   !/大小便|二便|两便|大便小便|排泄功能/.test(source)&&
   (/小便|尿|解手|排水/.test(source)!==/大便|排便|便秘|腹泻|拉肚|拉稀|便血|粪便/.test(source))){
   return {...m,rawState:m.state,state:'partial',audit:'最低要求分别包含排尿与排便，所引问答只支持其中一项。',facetConflict:true}
  }
  if(m.state!=='ok'||m.subject!=='self'||!m.a.length||!m.quote)return m;
  const declared=partsFrom(c).length>1&&/(?:@缺|@未问|@未获|@未提供)/.test(m.why);
  const unit=missingUnit(c,m,turns);
  if(!unit&&!declared)return m;
  return {...m,state:'partial',rawState:m.rawState||m.state,rawAsk:m.rawAsk||m.ask,rawQ:m.rawQ||[...m.q],
   audit:unit?'最低要求包含计量单位，原问答未能核实单位。':'模型在分项理由中明确标记了缺项，按部分取得处理。',facetConflict:true}
 }
 // Only a trigger for the model. No score or printable fact is inferred from
 // text overlap. Include everyday language for sequence, duration and side.
 function possibleOverlap(c,turns){
  const src=turns.map(t=>t.q+' '+t.a).join(' ');
  return partsFrom(c).some(p=>{
   const key=p.replace(/是否|当前|核实|有无|有没有|每次|为主|本人|患者|情况|变化/g,'');
   if(Array.from(key.slice(1)).some((_,i)=>src.includes(key.slice(i,i+2))))return true;
   if(/时间|时长|多久|几次|多长|持续|何时|频率/.test(p)&&/多久|几次|一直|多长|每次|一回|多会儿|几天|几秒|几分钟|才好|能缓|老是|什么时候/.test(src))return true;
   return /部位|位置|侧别/.test(p)&&/左边|右边|两边|哪边|哪儿|哪里/.test(src)
  })
 }
 function secondLook(c,m,turns){
  const parts=partsFrom(c);
  if(!ruleText(c)&&!c?.minimum?.startsWith('主诉分两要素'))return '';
  if(m.facetConflict)return '要素缺失';
  // Background supplied by the interviewer needs independent confirmation.
  if(m.state==='partial'&&m.quote&&turns.some(t=>m.q.includes(t.id)&&
    /(?:老师|医生|大夫|资料|病历|记录|听说|提过|看见|看到|写着|说过).{1,35}[，。；].{2,28}[？?]/.test(t.q)))return '提问前提';
  if(m.state==='partial'&&m.quote&&ruleText(c)&&
     (m.ask==='volunteer'||!/(未|没有|缺|不知|不详|不清|不明|仅|尚无|不确定|没|拒答|含糊)/.test(m.why)))return '最低要求';
  if(m.state==='absent'&&/仅|只|已有|提到|提及|问过/.test(m.why)&&
     /部分|部分取得/.test(ruleText(c))&&!/未提到|未提及/.test(m.why))return '分项漏问';
  if(m.state==='partial'&&/(?:过于|仅为?|只是|只给出|仅有)(?:大致|口语|估计|模糊)|信息不足|细节未明|未详述|未交代/.test(m.why)&&!/未问|未核实|未询问/.test(m.why))return '最低要求';
  if(m.state==='partial'&&/缺$/.test(m.why)&&!/未问|未核实|未询问/.test(m.why)&&
     /表现|影响|支持|帮助|协助|用药|药物|使用|活动|能力/.test(ruleText(c)))return '最低要求';
  if(m.state==='partial'&&/另评|不要求|不强求|不计入/.test(ruleText(c)))return '最低要求';
  const chief=c.minimum.startsWith('主诉分两要素');
  if(chief&&m.state==='ok'&&turns.some(t=>m.a.includes(t.id)&&
    /手术|开刀|确诊|出院|住院|入院|检查|受伤/.test(t.q)&&/多久|多少天|几天|什么时候|多长时间|哪天/.test(t.q)&&
    !/不适|症状|出现|难受|开始疼|什么时候开始/.test(t.q))&&
    !turns.some(t=>m.a.includes(t.id)&&/症状|不适|困难|发生|出现|疼|痛|难受|开始|加重/.test(t.q)&&/多久|什么时候|几天|多长|哪天/.test(t.q)))return '事件时间';
  if(chief&&m.state==='absent'&&turns.length>1&&turns.some(t=>t.a.length>5&&t.role===(c.source==='patient'?'患者':'家属')))return '主诉缺失';
  if(m.state==='absent'&&parts.length>1&&possibleOverlap(c,turns))return '分项漏问';
  if(!['ok','partial'].includes(m.state)||!m.quote||m.subject!=='self')return '';
  if(evidenceNotes(m).some(n=>!m.a.includes(n)))return '引文轮次';
  if(chief&&m.state==='ok'&&m.a.length>3)return '主诉范围';
  if(m.state==='partial'&&chief&&/未明确|未说明|无主诉|未述|不清|未明/.test(m.why))return '主诉缺失';
  if(m.state==='partial'&&/其他|全部|所有|还[有需]|未穷尽/.test(m.why)&&!/其他|全部|所有/.test(ruleText(c)))return '最低要求';
  if(m.state==='partial'&&(parts.length>1||/需求|困难|原因|影响|变化|方式|口语|大致|近似/.test(ruleText(c)))&&
   /(?:未|不)(?:明确|详|具体|说明|交代|说清|够|清楚|描述|提及|提供)|不足|仅口语|仅估|未给出|未明|未答|缺少细节/.test(m.why)&&
   !/未问|没问|未询问|拒答|只问|未核实|未追问/.test(m.why))return '最低要求';
  return ''
 }
 function narrowedReview(c,reason){
  const prompt=reason==='提问前提'?'护生在问题开头介绍的病史、转述他人的记录，不是本人答语。只评真正要问的内容和患者回答。若只拿本项当背景，实际所问和回答均在另一主题且没有确认该背景，本项应 absent、q=[]、a=[]，不引用其他主题。若确实问到或有主动回答，按原要求判。':
   reason==='主诉缺失'||reason==='事件时间'?'不要只看开场，通读每次回答。找出促使患者当前就诊的主要问题或具体功能困难，而非既往诊断或处理。若已说明异常但没说其时长，判部分。说明其开始时间或病程后才充分。':
   reason==='主诉范围'?'写精简主诉。只选足以说明本次主要问题、必要部位和对应病程的最小答语集合。取含具体症状描述和起始或持续时间的轮次；一次回答够用就不要重复。病情反复时补足本次加重变化。伴随细节、诱因、频度、生活影响、治疗经过和其他话题另有栏目，若不是主要问题就不引。逐一检查每条引用，去掉后不影响主诉就删去该引文。':
   '先读每句答语，按最低要求反查。明确描述行为、提出请求、表达对疾病或沟通的顾虑即可能符合该项。不要自动要求详细解释所有原因、列全药名或追加频次。名称中超过最低要求的细节不要额外要求，另评项目不要计入本项。未要求具体方式、精确数值、全部种类或确切时刻时不能自行追加；本人表达的信息、实际困难、口语行为或外观描述都可构成证据。用普通语言理解，如对称的两边也能说明侧别。结合相邻回答的指代与转折。从头逐轮复查每项最低要求，逐个写出证据。分别看某一要素是否已明确否认、用生活实例回答、以相对时长说明，前后文是否已互补。缺少非必需细节不应扣分。左右都出现已说明侧别。分别列举时必须逐一核实，不能由单个功能正常推断其他功能。不要用一个事件的时间替代另一个事件，也不要推断单位。';
  const pieces=partsFrom(c);
  const fields=pieces.length?'独立检查下列要素，前一项未答不要跳过其余项。'+pieces.map((s,i)=>(i+1)+'）'+s).join('；')+'。':'';
  const note='【独立复核】'+prompt+fields+'why 逐个标注要素@轮次，必要信息没有答则标@缺。a 列出证据轮号并集。多个必需要素中任何一项已回答且另一项未问，必须为 partial。全部未涉及时才是 absent。尊重提问对象和时点，明确否认有效，quote 仅摘一轮连续原话。';
  const short=reason==='主诉范围'?'主诉只要求本次主要问题和对应起始时间或病程。':
   c.minimum.split('【全表取证】')[0].split('【分项核对】')[0];
  return {...c,minimum:short.length+note.length<=2000?short+note:c.minimum}
 }
 function audited(packet,items,turns,legacy=false,prior=false){
  const rubric=new Map(items.map(c=>[c.id,c]));
  return new Map(packet.items.map(m=>{
   const audited=checkOralEvidence(rubric.get(m.id),m,turns,legacy);
   const safe=audited.state==='conflict'||audited.adjustAttribution===true?audited:m;
   return [m.id,prior||legacy?safe:verifyDimensions(rubric.get(m.id),safe,turns)]
  }))
 }
 function decision(m,turns,complete,c,legacy=false){
  const ids=ns=>uniq(ns).sort((a,b)=>a-b),targeted=['direct','follow'].includes(m.ask);
  const q=ids(m.q),a=ids(m.a),quote=m.quote.trim();
  const record={ask:m.ask,askedTurns:targeted?q:[],evidence:[],context:ids([...q,...a,...(m.rawQ||[]),...(m.rawA||[])]),
    information:'review',status:'review',value:'',spoken:false,reason:'模型证据需要核实，请对照原话。'};
  const hold=reason=>({...record,reason});
  if(m.state==='conflict'||m.subject==='other')return hold(m.audit||'陈述冲突、对象不明或原话校验未通过。');
  if(targeted!==!!q.length||m.q.length!==q.length||m.a.length!==a.length||
      q.some(n=>!turns[n-1]?.q.trim()))return hold('提问标记与引用轮次不一致。');
  if(m.state==='na'&&!q.length&&!a.length&&!m.value.trim()&&m.ask==='none')
   return {...record,status:'skip',information:'skip',ask:'na',reason:'模型判定本项不适用。请核对触发条件。'};
  if(m.state==='absent'&&m.ask==='none'&&!a.length&&!m.value.trim()){
   if(!complete)return {...record,status:'skip',information:'skip',reason:'记录不完整，不推定漏问。'};
   return {...record,status:'miss',information:'absent',reason:m.audit||'模型在完整记录中未找到对应提问或主动披露。可由教师核对。'}
  }
  if(targeted&&q.length&&!a.length&&!quote&&!m.value.trim()&&['unknown','absent'].includes(m.state)){
   return {...record,status:'partial',information:'unknown',reason:'已定位提问，未取得有效回答。'}
  }
  if(m.ask==='none'||!a.length||a.some(n=>!turns[n-1]?.a.trim()))return hold('未定位到来源相符的回答。');
  const evidence={...record,evidence:a,context:q.filter(n=>!a.includes(n))};
  if(m.state==='unknown'||(targeted&&m.state==='absent'))
   return {...evidence,status:'partial',information:'unknown',reason:'已有问答，但未获得明确资料。'};
  if(!['ok','partial'].includes(m.state)||m.subject!=='self'||!quote)return hold('缺少有效回答引文或陈述对象不明。');
  const proof=a.map(n=>turns[n-1]).find(t=>t.a.includes(quote)&&substantiveReply(t.a)&&oralClaimAllowed(c,t,m.quote,legacy));
  if(!proof)return hold('未找到可核实的患者资料，暂不计作充分。');
  // Only original words can reach the printable record. A short value may
  // replace the quote only if literally supported by it (identity fields).
  const literal=m.value.trim(),identity=['name','age','sex','A01.01','A01.02','A01.03','A01.04','A01.05'].includes(m.id);
  const value=identity&&literal&&quote.includes(literal)?literal:quote;
  const partialProfile=m.state==='partial'&&(identity||/^A0[1-4]\./.test(m.id));
  const row={...evidence,status:m.state,information:m.state,spoken:!partialProfile,value:partialProfile?'':value,
   reason:(targeted?'已核对提问轮次和回答原文。':'由回答者主动提供，未据此认定护生提问。')+
    (m.state==='partial'?'资料不完整，请继续追问。':'资料达到本项要求。')};
  if(!partialProfile&&!identity&&a.length>1){
   const parts=a.map(n=>({turn:n,text:turns[n-1].a}));
   if(parts.every(x=>substantiveReply(x.text)&&oralClaimAllowed(c,turns[x.turn-1],x.text,legacy))){
    row.parts=parts;row.value=parts.map(x=>x.text).join('　')
   }
  }
  return row
 }
 // A failed citation carries no usable judgement. Ask the same engine to
 // reconstruct it once from the original turns, without disclosing its first
 // verdict. Never request a new vote just because an item is partial or missed.
 function recoveryItems(packet,items,turns,prior=false){
  const checked=audited(packet,items,turns,false,prior);
  return items.filter(c=>{
   const m=checked.get(c.id);
   if(!m)return false;
   if(!prior&&secondLook(c,m,turns))return true;
   if(m.state==='conflict'){
    if(!m.a.length&&!m.quote&&/引文|原文校验|未通过来源|模型漏返|模型重复返回|格式不符/.test(m.why))return true;
    return !!m.audit&&/未问|没有问|未涉及|未核实/.test(m.why)&&/只问|仅问|只涉及|仅涉及/.test(m.why)
   }
   if(m.state!=='absent'||m.ask!=='none'||m.a.length||m.q.length)return false;
   const part=m.why.match(/(?:仅|只)(?:询问|问|核实)(?:了)?([^，,。；;]+)/)?.[1];
   return !!part&&Array.from(part.slice(1)).some((_,i)=>c.name.includes(part.slice(i,i+2)))
  }).map(c=>{
   const reason=!prior&&secondLook(c,checked.get(c.id),turns);
   if(reason)return narrowedReview(c,reason);
   const hint='【独立复核】按本项要求逐个找原话。亲属代述孩子等受评者的情况，以及患者本人关心家人的诉求，评价对象仍为 self。不要把他人的症状记给本人。只问到部分要素也须返回实际 q、a。当前发病不代表既往史。主动补充用 volunteer 且 q 为空。quote 必须只从一轮回答逐字连续摘录，不能拼接。';
   return {...c,minimum:c.minimum.length+hint.length<=2000?c.minimum+hint:c.minimum}
  })
 }
 // A reference in a note can never originate a new fact. When the second
 // pass drops a turn from its list but still points to it, require the
 // original certified citation on the same item, speaker and transcript.
 function reconcileRefs(c,a,b,turns){
  if(!a||!b||a.id!==c.id||b.id!==c.id||
    ![a,b].every(m=>m.subject==='self'&&['ok','partial'].includes(m.state)&&m.quote&&m.a.length))return b;
  const omitted=evidenceNotes(b).filter(n=>!b.a.includes(n));
  if(!omitted.length||!omitted.every(n=>a.a.includes(n))||!b.a.some(n=>a.a.includes(n)))return b;
  const ids=uniq([...b.a,...omitted]).sort((x,y)=>x-y);
  const role=c.source==='patient'?'患者':c.source==='family'?'家属':'';
  if(!role||!ids.every(n=>{
   const t=turns[n-1];
   return t?.id===n&&t.role===role&&substantiveReply(t.a)&&oralClaimAllowed(c,t,t.a)
  }))return b;
  const expanded={...b,a:ids,joined:omitted};
  if(checkOralEvidence(c,expanded,turns).state!==b.state)return b;
  return verifyDimensions(c,expanded,turns)
 }
 // "Nothing since then" answers the timing question. It does not by
 // itself deny an additional symptom. Remove only the mismatched citation.
 function limitDenial(m,turns){
  if(!m||!['ok','partial'].includes(m.state)||m.subject!=='self'||!m.quote||!m.a.length)return m;
  const rejected=[];
  for(const hit of m.why.matchAll(/([一-龥]{2,12}?)(?:明确|已|均)?(?:否认|阴性|未见)@(\d+)(?![\d/])/g)){
   const n=Number(hit[2]),t=turns[n-1];
   if(!m.a.includes(n)||!t||t.id!==n||!/最后|上次|上回|多久|什么时候|哪天|多长时间/.test(t.q))continue;
   if(!/(?:后来|之后|以后|再|从那|打那|一直).{0,6}(?:没|未)/.test(t.a)||
      !/(?:小时|分钟|钟头|天|周|月|早上|昨|前|点钟)/.test(t.a))continue;
   // Do not discard a separately named symptom or a direct inquiry.
   const term=hit[1].replace(/^(?:明确|已|均)/,'');
   if((t.q+t.a).includes(term)||/有无|有没有|是否|伴随|带不带/.test(t.q))continue;
   if(!/(?:没|未)(?:有|了|再|过|出现|发生|来|呢|啦|啊|也|得|见|[。！!，,\s])*$/.test(t.a))continue;
   rejected.push(n)
  }
  if(!rejected.length)return m;
  const a=m.a.filter(n=>!rejected.includes(n)),q=m.q.filter(n=>!rejected.includes(n));
  const safe=a.some(n=>turns[n-1].a.includes(m.quote))&&(!m.q.length||q.length);
  return {...m,rawState:m.rawState||m.state,rawQ:m.rawQ||m.q,rawA:m.rawA||m.a,
   state:safe?'partial':'conflict',a,q,value:'',
   audit:'第 '+uniq(rejected).join('、')+' 轮只交代事件的时间及此后是否再发生，不能确认另一症状为阴性。该轮未用于回填。'}
 }
 // Keep the speaker and topic of each clause. A chart fact in the
 // introduction to a different question is not a patient response.
 function spokenScope(c,m,turns){
  m=limitDenial(m,turns);
  if(!c||!m||!['ok','partial'].includes(m.state)||m.subject!=='self'||!m.quote||
      !m.a.length||!m.q.length||!['direct','follow'].includes(m.ask))return m;
  const rule=ruleText(c),asked=turns.filter(t=>m.q.includes(t.id));
  const raw={rawA:m.rawA||m.a,rawQ:m.rawQ||m.q,rawAsk:m.rawAsk||m.ask,rawState:m.rawState||m.state};
  if(m.state==='partial'&&m.a.length===1&&asked.length===1&&m.a[0]===asked[0].id&&
    /仅(?:有|说明|确认|提及|得知)|只(?:有|确认|提到)/.test(m.why)&&/未|缺|不明/.test(m.why)){
   const {q,a}=asked[0],hit=q.match(/^(.{0,30}(?:医生|老师|医师|记录|病历|资料|报告|听说|写着).{1,45}[。；，,])([^。；，,]{2,32}[？?])$/);
   if(hit&&rule&&!/[？?]/.test(hit[1])&&!/确认|对吗|是不是|是吗|对不对|没错/.test(hit[2])&&
     !/^(?:是|对|嗯|没错|不|没有|没做|记得|当时|那次)|[\d一二两三四五六七八九十]+(?:年|月|日|周|天)/.test(a.trim())){
    const overlaps=str=>Array.from(rule.matchAll(/(?=([一-龥]{2}))/g),x=>x[1]).some(v=>str.includes(v));
    if(overlaps(hit[1])&&!overlaps(hit[2]+a)){
     return {...m,...raw,rawQuote:m.quote,rawValue:m.value,ask:'none',q:[],a:[],state:'absent',quote:'',value:'',
       audit:'本项只见于护生转述的背景。实际提问及答语涉及另一主题，没有取得对该背景的确认。'}
    }
   }
  }
  if(!rule||/听力|听觉|听清|说话能力|交流意愿|意识|定向力/.test(c.name))return m;
  const social=q=>/(?:能听(?:得)?清楚?|听得清楚?|能听见)(?:我|我的|我说|我说的|我说话|我的话|我的问题|问题|声音)?(?:了|吗|吧|么|呢)*[？?。]?$/.test(q)&&
    !/平时|平常|之前|最近|相比|两边|哪边|距离/.test(q)||
    !/[？?]/.test(q)&&/您好|你好|实习|护生|跟班|叫号/.test(q)&&!/多长|多久|哪儿|哪边|说说|讲讲|什么|怎么|有没有|是否/.test(q);
  const origin=asked.find(t=>m.a.includes(t.id)&&t.a.includes(m.quote)&&social(t.q));
  if(!origin)return m;
  // Acknowledging an earlier disclosure before asking about a new topic
  // does not constitute elicitation of the original fact.
  const notes=evidenceNotes(m);
  const aside=t=>t.id>origin.id&&/(?:刚才|前面|前头|之前|刚刚|方才)?.{0,5}您(?:刚才|刚刚|之前)?说.{1,30}[，。]/.test(t.q)&&
    !/对吗|没错|是不是|对不对|确认/.test(t.q)&&!t.a.includes(m.quote)&&
    ((notes.length&&notes.every(n=>n===origin.id))||
      (/合起来|一共|加起来|合计/.test(t.q)&&/夜间|白天|上午|下午|静息|活动时/.test(rule)&&!/合计|一共|合起来/.test(rule)));
  if(!asked.every(t=>social(t.q)||aside(t)))return m;
  const a=m.a.filter(n=>!asked.some(t=>t.id===n&&aside(t)));
  return {...m,...raw,a,q:[],ask:'volunteer',audit:'这项资料由回答者主动提供。寒暄、确认能否交谈或复述后转问其他内容不计为针对本项的提问。'}
 }
 function merge(out,session,plan,custom){
  const h=session.hybrid;
  let items=h.scope==='interview'?interviewRubric(plan,custom):rubric(plan,custom);
  // Old judgements are valid only with their exact original transcript and rubric.
  const previous=h.bind?.startsWith?.('["'+RULES_VERSION+'",')?true:
   h.bind?.startsWith?.('["'+RULES_VERSION+'-interview2",')?395:false;
  let legacy=previous===true;
  if(h.scope==='interview'&&h.bind!==bind(plan,session,items,previous)){
   const old=[...(previous===395?[catalogRubric395(plan,custom)]:[]),catalogRubric394(plan,custom),previousRubric(plan,custom)].find(r=>h.bind===bind(plan,session,r,previous));
   if(old){legacy=previous!==395;items=old}
  }
  if(h.schema!=='wenji-ai/1'||h.bind!==bind(plan,session,items,previous)){
   out.warnings.push('问答、清单或判读版本已变更。原模型结果已停用，请重新判读。');return
  }
  let first,second,recovery=false;
  try{
   first=verified(h.first,h.first.model,items,out.turns,legacy);
   if(h.second){
    if(h.recovery===true){
     if(legacy||h.scope!=='interview'||h.second.model!==first.model)throw Error();
     const allowed=new Set(recoveryItems(first,items,out.turns,!!previous).map(c=>c.id));
     if(!h.second.items.length||h.second.items.some(i=>!allowed.has(i.id)))throw Error();
     recovery=true
    }
    const ids=h.second.items.map(i=>i.id);
    second=verified(h.second,h.second.model,items.filter(i=>ids.includes(i.id)),out.turns,legacy)
   }
  }catch{out.warnings.push('模型记录未通过校验，请重新判读。');return}
  const criteria=new Map(items.map(c=>[c.id,c]));
  const checked=audited(first,items,out.turns,legacy,!!previous),rechecked=second&&audited(second,items,out.turns,legacy,!!previous);
  const complete=assessmentSources.get(out)?.complete===true;
  let pending=0;
  for(const r of out.rows){
   const a=previous?checked.get(r.id):spokenScope(criteria.get(r.id),checked.get(r.id),out.turns),reply=rechecked?.get(r.id);
   if(!a||r.status==='document'||r.mode==='closed')continue;
   const criterion=criteria.get(r.id);
   const joined=!previous&&recovery&&criterion?reconcileRefs(criterion,a,reply,out.turns):reply;
   const b=previous?joined:spokenScope(criterion,joined,out.turns);
   r.ai={first:a,second:b};
   if(!previous&&!legacy){
    r.ai.threshold=ruleText(criterion);
    r.ai.facets=partsFrom(criterion);
    if(criterion.minimum.startsWith('主诉分两要素'))r.ai.facets=['本次主要问题','对应的起始时间或时长'];
    if(b&&recovery)r.ai.checkReason=secondLook(criterion,a,out.turns)||'原话或来源'
   }
   if(r.reviewed||r.status==='skip')continue;
   let vote=decision(a,out.turns,complete,criteria.get(r.id),legacy);
   if(b){
    const check=decision(b,out.turns,complete,criteria.get(r.id),legacy);
    if(recovery){
     // Supplemental reviews cannot erase a verified answer. For a
     // citation-only review preserve the status and reject unsupported swaps.
     const kind=r.ai.checkReason;
     const cited=check.spoken&&check.evidence.length&&['ok','partial'].includes(check.status);
     const fact=vote.spoken&&vote.evidence.length;
     // A turn previously excluded as unrelated cannot become clinical
     // evidence through a new interpretation of its neighbouring turns.
     const excluded=a.state==='absent'&&a.audit&&a.rawA?.length&&
       cited&&b.a.some(n=>a.rawA.includes(n));
     const scope=kind==='主诉范围'||kind==='引文轮次';
     if(excluded||kind&&kind!=='原话或来源'&&(
       (fact&&!cited&&!(kind==='提问前提'&&check.status==='miss'&&!b.audit&&b.state==='absent'&&!b.quote))||(cited&&evidenceNotes(b).some(n=>!b.a.includes(n)&&!b.rawA?.includes(n)))||
       (scope&&(vote.status!==check.status||!a.a.some(n=>b.a.includes(n))))||
       (kind==='主诉范围'&&b.a.length>=a.a.length)||
       (kind==='最低要求'&&(!a.a.every(n=>b.a.includes(n))||!cited))||
       (kind==='主诉缺失'&&!cited&&a.state==='absent')||
       (kind==='事件时间'&&!cited)||
       (kind==='分项漏问'&&!cited))){
      r.ai.kept=true
     }else if(cited||
       (check.status==='miss'&&complete&&b.state==='absent'&&!b.quote&&!b.audit)){
      vote={...check,reason:'补核已通过原话和来源校验。'+check.reason};
      r.ai.recovered=true
     }else{
      vote={...vote,status:'review',information:'review',spoken:false,value:'',reason:'补核仍无可靠证据，请教师核对。'};
      delete vote.parts
     }
    }else if(check.status!==vote.status||check.information!==vote.information){
     Object.assign(vote,{status:'review',information:'review',spoken:false,value:'',reason:'两次判读不一致，请教师核对。'});
     delete vote.parts
    }
   }
   delete r.parts;Object.assign(r,vote);
   if(r.status==='review'&&!isGiven(plan,S.state(plan,r.id)))pending++
  }
  out.hybrid={first,second,recovery,pending,legacy:legacy||previous===395,at:h.at,fallback:h.fallback===true};
 }
 function detail(r){
  if(!r.ai)return '';
  const threshold=r.ai.threshold?'<p><b>最低要求</b>　'+esc(r.ai.threshold)+'</p>':'';
  const facets=r.ai.facets?.length?'<p><b>分项核对</b>　'+r.ai.facets.map((v,i)=>esc((i+1)+'．'+v)).join('　')+'</p>':'';
  const reason=r.ai.checkReason?'<p>补核范围 · '+esc(r.ai.checkReason)+(r.ai.kept?' · 保留首次证据':r.ai.recovered?' · 已采纳补核结果':'')+'</p>':'';
  const explain=m=>esc(m.why.replace(/@(\d+(?:\/\d+)*)/g,(s,g)=>g.split('/').every(n=>m.a.includes(+n))?'〔第 '+g.replaceAll('/','、')+' 轮〕':'〔轮次未核实〕').replace(/@缺/g,'〔缺项〕'));
  return '<section class="wj-evidence"><h4>模型判读与原话</h4>'+threshold+facets+reason+[r.ai.first,r.ai.second].filter(Boolean).map((x,i)=>
   '<p><b>'+(i?'复核':'初判')+' · '+esc(stateNames[x.rawState||x.state])+'</b>　'+esc(asks[x.rawAsk||x.ask])+
   ((x.rawQ||x.q).length?' · 提问第 '+(x.rawQ||x.q).join('、')+' 轮':'')+'</p>'+
   (x.quote||x.rawQuote?'<p>'+(x.rawQuote?'未采纳的引文 · ':'')+'回答第 '+(x.rawA||x.a).join('、')+' 轮　“'+esc(x.rawQuote||x.quote)+'”</p>':'')+'<p>'+explain(x)+'</p>'+
   (x.joined?'<p>复核理由提及且初判已核实的回答 · 第 '+x.joined.join('、')+' 轮</p>':'')+
   (x.audit?'<p><b>本机核对 · '+esc(stateNames[x.state])+' · '+esc(asks[x.ask])+'</b>　'+esc(x.audit)+'</p>':'')).join('')+'</section>'
 }
 const failures=new WeakMap();
 let running=null,opening=false;
 function banner(s,out){
  if(wk().demo)return '';
  const active=pilot(),h=out.hybrid;
  const pending=running===s;
  const many=eligible(out.rows);
  const unchecked=many.length&&many.every(r=>r.status==='review');
  const name=h?label(h.first.model)+(h.recovery?' · 补核 '+h.second.items.length+' 项':h.second?' + '+label(h.second.model):''):'';
  const title=pending?'模型正在判读，当前结果尚未更新':h?'模型主判 · '+name:(s.hybrid?'原模型结果已停用 · 本机预览':'本机预览 · 未使用模型');
  let text=h?('本次估算 ¥'+(h.first.cost+(h.second?.cost||0)).toFixed(5)+' · 输入 '+(h.first.input+(h.second?.input||0))+' / 输出 '+(h.first.output+(h.second?.output||0))+' Token · 需复核 '+h.pending+' 项'+(h.fallback?' · 二次复核未完成':'')):
   active?'确认后将用 DeepSeek 对照当前清单判读，原话可逐项核对。':'仅在问迹主站提供模型判读，当前使用本机规则。';
  if(h?.legacy)text+=' · 按原清单保留，重新判读可使用细化标准。';
  if(unchecked)text=h?'所有证据均需复核，请先核对清单、发言人和引文，不按零分处理。 '+text:'本机未能核实这些考点。请核对病例和发言人。'+text;
  if(pending)text='请保留此页，完成后自动更新图表。';
  const failed=failures.get(s);
  return '<section class="wj-hybrid between wrap"><div><strong>'+esc(title)+'</strong><p>'+esc(text)+'</p>'+
    (failed?'<p class="gold" role="alert">'+esc(failed)+'</p>':'')+'</div><div class="row wrap">'+
    (h&&h.pending?btn('status','核对原话','lineList','','review'):'')+(s.hybrid&&!pending?btn('aiClear','恢复本地判读','','link'):'')+
    (active&&!pending&&adminUI.identity().active?btn('managementReview','按管理配置判读','','link'):'')+
    (active&&!pending?btn('hybrid',h?'重新判读':'使用 DeepSeek 判读','activity','primary'):'')+'</div></section>'
 }
 function clear(){
  if(cur()?.hybrid&&confirm('清除本次模型判读并恢复本地结果？教师复核意见会保留。')){
   delete cur().hybrid;
   if(typeof visitStats!=='undefined')visitStats.update?.(cur());
   draw()
  }
 }
 function errorText(e){
  return e?.name==='AbortError'?'请求超时，请稍后核对调用状态。':e instanceof TypeError?'网络连接异常，请稍后再试。':e.message
 }
 async function dialog(management=false){
  if(!pilot()||wk().demo||!cur()||opening)return;
  if(running)return inform('上一份问诊仍在判读，请稍候。');
  if(management&&!adminUI.identity().active)return;
  const getItems=management?rubric:interviewRubric;
  const w=wk(),s=cur(),plan=w.p,items=getItems(plan,w.custom),binding=bind(plan,s,items);
  const parsed=Transcript.parseText(s.raw.trim()),turns=onlyTurns(parsed.turns);
  const current=()=>cur()===s&&wk()===w&&plan===w.p&&pilot()&&binding===bind(plan,s,getItems(plan,w.custom));
  const onPage=()=>current()&&page==='results'&&analysisTab==='charts';
  let cfg;
  opening=true;
  try{
   checkFields(items,turns);
   cfg=await (management?status():assessmentStatus());
   if(!cfg.enabled||!cfg.configured)fail('主站模型服务尚未启用，请联系管理员。');
   if(!management&&(cfg.primary!==defaultModel||typeof cfg.guest!=='boolean'||(cfg.guest&&!Number.isFinite(cfg.remaining))))fail('模型服务版本不匹配，请刷新页面。')
  }catch(e){
   if(onPage()){
    failures.set(s,'尚未发送问诊。'+errorText(e));if(!$('pop').open)draw();inform(failures.get(s))
   }
   return
  }finally{opening=false}
  if(!onPage()||$('pop').open)return;
  const quota=management?'使用管理员配置和管理调用额度。'+(cfg.review?'有疑问的条目会向 '+label(cfg.secondary)+' 再发送完整问答进行复核。':''):cfg.guest?'访客按公网 IP 累计共用 1 元体验额度，剩余 ¥'+cfg.remaining.toFixed(5)+'。提交前会预留费用，额度不足可登录后继续。':'已登录，不设个人费用上限。';
  modal(management?'按管理配置判读':'确认使用 DeepSeek 判读',
   '<div class="wj-assessment-head"><b>'+esc(stageLabel())+'</b>　'+turns.length+' 轮问答 · '+items.length+' 个口述考点</div>'+
   '<p>'+esc(s.title)+' · '+(s.complete&&!parsed.ambiguous?'完整问诊':'问诊片段，未提及的项目不认定为漏问')+'</p>'+
   '<p>'+esc(quota)+' 受站点总预算和服务容量限制。</p>'+
   (management?'':'<p>若出现分项缺漏、证据范围不清、引文校验失败或判定矛盾，将把这些考点和同一份问答再发给 DeepSeek 补核一次。两次用量合计，访客共用原体验额度。</p>')+
   '<p>确认后，问迹经首尔服务器把以下问答与考点发送至阿里云百炼北京地域，由 '+esc(label(cfg.primary))+' 判读。仅限脱敏模拟资料。提交后关闭窗口不会中止调用。</p>'+
   '<details><summary>核对发送内容及清单</summary><pre class="wj-send">'+esc(JSON.stringify({items,turns},null,2))+'</pre></details>'+
   '<label class="check"><input id="wjAIConsent" type="checkbox">已核实为脱敏模拟资料，同意发送并使用本次额度。</label><p role="status" id="wjAIStatus"></p>',
   btn('close','仅看本机结果')+'<button type="button" class="btn primary" disabled id="wjAIRun">确认判读</button>');
  const ok=$('wjAIConsent'),go=$('wjAIRun'),msg=$('wjAIStatus');
  if(cfg.guest&&cfg.remaining<=0){ok.disabled=true;msg.textContent='此 IP 体验额度已用完，请登录后再试。';return}
  ok.onchange=()=>go.disabled=!ok.checked||!!running;
  go.onclick=async()=>{
   if(running||!ok.checked||!current())return;
   running=s;failures.delete(s);go.disabled=ok.disabled=true;msg.textContent='正在逐项判读，请稍候…';
   try{
    const first=await run(cfg.primary,items,turns,!management);
    if(!w.sessions.includes(s)||plan!==w.p||binding!==bind(plan,s,getItems(plan,w.custom))){
      inform('问诊或考点已经改变，本次判读未应用。');return
    }
    const data={schema:'wenji-ai/1',scope:management?'admin':'interview',bind:binding,first,at:new Date().toISOString()};
    if(!management){
     const held=recoveryItems(first,items,turns).filter(i=>!s.manual?.[i.id]);
     if(held.length){
      if(!current()||!go.isConnected)data.fallback=true;
      else{
       msg.textContent='正在核对 '+held.length+' 个考点的原话，请稍候…';
       try{
        data.second=await run(cfg.primary,held,turns,true);data.recovery=true
       }catch{data.fallback=true}
      }
     }
    }
    if(management&&cfg.review&&cfg.secondary!==cfg.primary){
     const checked=audited(first,items,turns);
     const held=items.filter(i=>!s.manual?.[i.id]&&decision(checked.get(i.id),turns,s.complete&&!parsed.ambiguous,i).status==='review');
     if(held.length){
      if(!current()||!go.isConnected)data.fallback=true;
      else{
       msg.textContent='正在复核 '+held.length+' 个考点…';
       try{data.second=await run(cfg.secondary,held,turns)}catch{data.fallback=true}
      }
     }
    }
    const preview=analyze(plan,{...s,hybrid:data},w.custom);
    if(!preview.hybrid)fail('结果未能与当前问诊匹配，请核对记录。');
    if(preview.hybrid.pending===items.length)fail('本次模型返回的证据均未通过原话核验，请检查问答和病例。');
    s.hybrid=data;
    if(current()&&typeof visitStats!=='undefined')visitStats.update?.(s);

    if(go.isConnected)shut();
    inform(current()?'模型判读完成，已按原话更新结果。':'原问诊记录已完成判读，请返回对应方案查看。')
   }catch(e){
    const text='未替换原有结果。'+errorText(e);
    failures.set(s,text);msg.textContent=text;
    if(!go.isConnected)inform(text)
   }finally{
    running=null;
    if(current()&&page==='results')draw()
    else localArchive.captureResult(w)
   }
  }
 }
 function offer(){
  if(!pilot()||wk().demo||!cur()||running)return;
  dialog().catch(e=>inform('本次保留本机预览。'+errorText(e)))
 }
 return {main,api,offer,interviewRubric,recoveryItems,facets,partsFrom,evidenceNotes,verifyDimensions,reconcileRefs,limitDenial,spokenScope,models,defaultModel,status,configure,run,copd,merge,restore,banner,detail,dialog,clear,rubric,bind}
})();
