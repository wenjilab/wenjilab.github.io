// Only evidence in this transcript can be used to fill the assessment.
// Keep parser results out of the score payload and exported plan.
const assessmentSources=new WeakMap();
function substantiveReply(raw){
 const a=String(raw??'').trim();
 if(!/[\p{L}\d]/u.test(a)||/录音缺失|转写缺失|无法辨认|转写中断|录音中断|未转写|^[（(【\[]?听不清[）)】\]]?[。.]?$|(?:录音|转写|声音)听不清|无应答|无回答|没有回答|拒答/.test(a))return false;
 return !/^(?:(?:我|也|这个|具体|还|暂时|实在|真|不是|都|就|可|太|现在|自己|的|啊|呀|呢|了|吧|嗯|哦|抱歉|不好意思|谢谢|说不[出准清](?:来|楚)?|不[太大]?(?:清楚|知道|确定|记得|方便说|便回答|想说|愿说|愿意回答|好说)|记不[得清住]|忘了?|没(?:量|测|算)过|没留意|没注意|没什么要补充|没什么补充|没有要补充|没法回答|多少|缺失|沉默|[（()）【】\[\]。！!，,、.\s]))+$/.test(a)
}
function interviewFacts(turns,cfg={}){
 const result=extract(turns,false,{explicitHome:true,...cfg});
 const seen=new Set(),forms={
  'A01.04':/民族|什么族/,'A01.05':/出生|生在何处/,
  'A03.01':/工作|职业|做什么的|上班|退休/,'A03.03':/学历|文化程度|读[过到]|毕业|上过.*学/,
  'A03.04':/现住|住址|住在|住哪|住什么地方|家在哪/,'A03.05':/联系人|联系谁|联系哪|通知谁|联系.*家人/,
  'A04.01':/病史.*(?:谁|本人|自己|提供|陈述)|谁.*(?:陈述|提供).*病史/
 };
 const specs=Object.entries(forms).map(([key,re])=>{
  const b=Studio.basics.get(key);
  const f={key,label:profileFields[key],code:key,rows:b.rows,source:'patient',status:'empty',value:null,evidence:[],answers:[],asked:[],verified:[],uncertain:[]};
  result.facts[key]=f;return [f,re]
 });
 for(const {id,q,a,role} of turns){
  if(role!=='患者')continue;
  const asked=specs.filter(([,re])=>re.test(q));
  for(const [f] of asked){
   f.asked.push(id);
   if(a.length>150||!substantiveReply(a)||/可能|好像|记不|不清楚|不确定|不知道|说不|忘了|不想说|不方便|拒绝|不记得|不太清楚|[？?]/.test(a)){
    f.uncertain.push({turn:id,reason:/不想说|拒绝|不方便/.test(a)?'拒答':'不详'});continue
   }
   const text=a.trim().replace(/[。！!，,\s]+$/,'');
   let m=null;
   switch(f.key){
    case 'A01.04':
     m=text.match(/(?:^|[，,、\s])(?:我(?:是)?|民族(?:是|为)?[：:]?)?([\u4e00-\u9fff]{1,6}族)(?=$|[，,、。\s])/);
     if(m&&!/^(?:汉|回|满|蒙古|壮|土家|苗|彝|藏|维吾尔|朝鲜|侗|瑶|白|哈尼|哈萨克|傣|黎|傈僳|水|纳西|畲|羌|土|布依|仫佬|仡佬|锡伯|高山|京|东乡|拉祜|佤|达斡尔|撒拉|布朗|毛南|塔吉克|普米|阿昌|怒|鄂温克|柯尔克孜|德昂|保安|俄罗斯|裕固|乌孜别克|门巴|鄂伦春|独龙|塔塔尔|赫哲|珞巴|基诺)族$/.test(m[1]))m=null;
     break;
    case 'A01.05':case 'A03.04':{
     const born=f.key==='A01.05';
     const part=born?text.match(/(?:^|[，,。])(?:我)?(?:出生(?:地)?(?:是|在|于)?|生在)([^，,。；;]{2,36})/):
        text.match(/(?:^|[，,。])(?:我)?(?:现在|目前|一直)?(?:居住在?|住在?|家在|住址是)([^，,。；;]{2,36})/);
     const origin=born&&text.match(/^(?:我)?(?:是)?在(.{2,28})出生(?:的)?$/);
     const place=part?.[1]||origin?.[1]||(asked.length===1?text:'');
     if(/^[\u4e00-\u9fff\d]{2,36}$/.test(place)&&!/不|没有|无|以前|哪|拒|未|老伴|爱人|父|母|姐姐|女儿|儿子|和|一起|家属|同住|医院|病房|床号|住|出生|生在|工作|读书|上学|老家|暂时|忘|出差|目前|我|来过|搬|现居|籍贯/.test(place)&&/(省|市|区|县|镇|乡|村|路|街|号|北京|天津|上海|重庆|广州|深圳|南京|成都|武汉|杭州)/.test(place))m=[place,place];
     break
    }
    case 'A03.01':
     m=text.match(/^(?:我(?:是|做|现在是|之前是|以前是)?|职业是)?((?:退休|离休)(?:了|[（(]原?[\u4e00-\u9fff]{2,12}[）)])?|(?:退休|在职|原)?(?:工人|教师|老师|护士|医生|农民|农户|职员|司机|学生|工程师|会计|个体户|公务员|自由职业者|无业|待业|图书管理员|在校学生|制造业工人|仓库管理员|社区工作人员|中学教师|商店营业员|个体经营者|软件工程师|店员|销售员|保安|厨师|军人|服务员|家庭主妇|职工|务农|务工人员))$/);
     if(!m&&/^(?:我)?(?:(?:以前|之前|原来)是.{2,12}[，,](?:现在|已经)?退休了?|(?:已经|现在)?退休了?[，,](?:以前|之前|原来)是.{2,12})$/.test(text)&&!/[不没未]/.test(text))m=[text,text];
     break;
    case 'A03.03':
     m=text.match(/^(?:我|学历|文化程度|是|读到|上到|读了)*((?:没上过学|未上过学|小学|初中|高中|中专|职高|大学|大专|本科|大学本科|专科|研究生|硕士|博士)(?:毕业|学历|文化|肄业)?)$/);break;
    case 'A03.05':
     m=text.match(/^(?:(?:可以|请|就)?联系|紧急联系人是|联系人是|通知)?(?:我(?:的)?)?((?:老伴|爱人|丈夫|妻子|儿子|女儿|配偶|父亲|母亲|哥哥|姐姐|弟弟|妹妹|儿媳|朋友|家属)[，, ]?(?:叫|名字叫|姓名是)?[\u4e00-\u9fff]{2,4}|[\u4e00-\u9fff]{2,4}[（(，, ](?:是我|我)?(?:老伴|爱人|丈夫|妻子|儿子|女儿|配偶|父亲|母亲|哥哥|姐姐|弟弟|妹妹|儿媳|朋友)[）)]?)$/);
     if(m&&/可以|一下|就行|就好|知道|就成|不用|没有|不在|不行|帮忙|照顾|没来|不来|联系不上|在家|方便/.test(m[1]))m=null;
     break;
    case 'A04.01':
     m=text.match(/^((?:是|由)?(?:我本人|我自己|本人|自己|我)(?:来)?(?:说|讲|提供|陈述|叙述|回答)?的?|患者本人(?:陈述|自述)?)$/);break
   }
   if(m){f.evidence.push({turn:id,role,quote:m[1],value:m[1],kind:'response'});f.answers.push(id);seen.add(id)}
  }
 }
 for(const [f] of specs){
  const vv=uniq(f.evidence.map(e=>e.value));
  if(vv.length===1){f.value=vv[0];f.status='asked'}
  else if(vv.length>1){f.status='conflict';result.hold.push(f.key)}
  else if(f.uncertain.length)f.status=f.uncertain.some(u=>u.reason==='拒答')?'refused':'unknown';
  else if(f.asked.length)f.status='check'
 }
 result.unparsed=result.unparsed.filter(id=>!seen.has(id));
 return result
}
// 使用现有清单及话轮分析器。模拟病例事实只参与可评性检查，不作为护生取得的回答。
function analyze(plan,session={},custom=Studio.definition(plan)?.config?.custom) {
  const selected=Studio.active(plan).filter(c=>c.exam),raw=String(session.raw??'').trim();
  const {turns,ambiguous,objective}=raw?Transcript.parseText(raw):{turns:[],ambiguous:false};
  const warnings=[],complete=session.complete===true&&turns.length>0;
  const primary=!!session.hybrid;
  const copd=!primary&&copdRulesApply(plan), enabled=selected.map(c=>c.id);
  const cfg={enabled,complete,original:false,ambiguous,explicitHome:true};
  const result=copd&&turns.length?interviewFacts(turns,cfg):null;
  const d=primary?null:clinicalTemplate(plan);
  const template=Studio.definition(plan);
  const clinical=d&&turns.length?clinicalAssessment(plan,d,selected,turns,complete,custom):null;
  const votes=new Map(result?evaluate(result,cfg).map(x=>[x.key,x]):[]);
  const byTurn=new Map(turns.map(t=>[t.id,t]));
  const order={'咳痰':['sput','color','texture','amount','ease'],'气促':['exert','limit'],'吸烟史':['smoke','packs','years'],'吸入用药':['drug','freq','tech'],'居家氧疗':['home','hours']};
  const keyOrder=Object.values(order).flat(),groupOf=key=>Object.keys(order).find(k=>order[k].includes(key));
  const sortIds=ns=>uniq(ns.filter(n=>byTurn.has(n))).sort((a,b)=>a-b);
  const codeTurns=new Map();
  for(const t of turns){
    const codes=t.q.match(/(?:[A-R]\d{2}\.\d{2}|X01\.[A-Z0-9_]{1,24})(?![A-Z0-9_])/g)||[];
    if(codes.length===1){
      if(!codeTurns.has(codes[0]))codeTurns.set(codes[0],[]);
      codeTurns.get(codes[0]).push(t);
    }
  }
  // 试审案例的人工标注以问答原文定位。插入或删去一轮后不会套用旧序号。
  const originalIndex=new Map(CATALOG.turns.map(t=>[t.q+'\n'+t.a,t.id]));
  const crossRef=new Map();
  for(const t of turns){
    const n=t.role==='患者'&&originalIndex.get(t.q+'\n'+t.a);
    if(n)crossRef.set(n,t.id);
  }
  const example=copd&&['A','B','C','D'].includes(session.id)&&crossRef.size>=29;
  const contextMap={sput:[4],color:[4,7,29],texture:[7],amount:[4,7,8],ease:[7,8],exert:[4,5],limit:[5,6,29],smoke:[20],packs:[20,21],years:[20,21],drug:[11,14],freq:[14,15],tech:[14,28,30],home:[16],hours:[16,17]};
  const noAnswer=a=>!a.trim()||/录音缺失|转写缺失|无法辨认|转写中断|录音中断|未转写|^[（(【\[]?(听不清|无应答|无回答|缺失)[）)】\]]?$|^…+$/.test(a.trim());
  const badTranscript=ambiguous||turns.some(t=>noAnswer(t.a));
  if(!turns.length)warnings.push('尚未导入问答，暂无可评价的话轮。');
  else if(!complete)warnings.push('当前为问诊片段，不能据此确认漏问。');
  if(badTranscript)warnings.push('存在连续提问或缺失回答，请核对说话人和话轮边界。');
  if(result?.unparsed?.length)warnings.push('第'+result.unparsed.slice(0,8).join('、')+(result.unparsed.length>8?'等':'')+'轮有未识别内容，请回查原文。');
  if(result?.hold?.length)warnings.push('部分陈述需要核对，暂不判为资料充分。');
  if(!primary&&!copd&&turns.length)warnings.push(reviewHint(plan));
  const rows=selected.map(c=>{
    const {id,code,name,source,mode,row,minimum}=c;
    const group=groupOf(id)||CATALOG.groups[code[0]]||'其他';
    const patient=source==='patient',role=patient?'患者':'家属';
    const z=patient?votes.get(id):null,f=patient?result?.facts[id]:null;
    const manual=session.manual?.[id],marked=byTurn.get(Number(manual?.turn));
    const matches=codeTurns.get(code)?.filter(t=>t.role===role)||[];
    const assigned=example&&contextMap[id]?contextMap[id].map(n=>crossRef.get(n)):z?.triggers||[];
    let context=sortIds(assigned),evidence=sortIds(z?.evidence||[...(f?.answers||[]),...(f?.asked||[]),...(f?.verified||[]),...(f?.uncertain||[]).map(u=>u.turn)]);
    evidence=evidence.filter(t=>byTurn.get(t).role===role);
    let reviewed=false,spoken=false,parts,information,status='review',value='',reason='',hint=hints[id]||minimum||'对照本项要求，结合原话复核。';
    let label=z?.state||f?.status;
    const absent=!c.value&&!(example&&c.trial);
    if(source==='document'){
      status='document';reason='需要独立核对病历或查体资料，不纳入问诊统计。';context=[];evidence=[];
    }else if(mode==='closed'){
      status='skip';reason='本方案未开放此项。';context=[];evidence=[];
    }else if(!turns.length){
      status='skip';reason='尚无问答可供核对。';
    }else if(primary){
      // Construct neutral rows before attaching the checked model packet.
      // Template answers and the legacy classifiers have no vote in this mode.
      evidence=[];context=[];reason='等待有效的模型证据。';
      if(code==='A03.02'&&c.value==='不适用'&&template?.reporter==='family'){
        status='skip';reason='病例明确标注婚姻状况不适用。'
      }
    }else if(clinical?.byId.has(id)){
      ({status,value,evidence,context,reason,spoken=false,parts,information}=clinical.byId.get(id));
      context.push(...matches.map(t=>t.id));
    }else if(!f){
      context=matches.map(t=>t.id);
      if(absent) {status='skip';reason='病例事实尚未设定，需教师核对。'}
      else if(!complete&&!matches.length){status='skip';reason='问诊片段中未定位到本项，暂不评价。';}
      else reason=matches.length?'已按清单编号定位，需教师核对回答是否达到要求。':
        code==='B01.01'&&clinical?'未定位到明确的就诊原因，请核对开场问答。':'此项暂无匹配的本机判读规则，请用主站模型判读或由教师核实。';
    }else if(['off','cannot','inaudible','refused','outside'].includes(label)){
      status='skip';
      reason=({off:'本次未触发该项追问条件。',cannot:'现有记录不足以判断是否漏问。',inaudible:'录音或转写缺失，暂不评价。',refused:'患者拒答，暂不评价。'})[label]||'未纳入当前判定范围。';
    }else if(['asked','verified','vol'].includes(label)&&f.value&&evidence.length){
      const proof=sortIds(f.evidence.filter(e=>e.value===f.value&&e.role===role&&byTurn.get(e.turn)?.a.includes(e.quote)).map(e=>e.turn));
      context.push(...evidence);evidence=proof;
      if(proof.length){status='ok';value=f.value}
      reason=!proof.length?'缺少可核对的回答，请复核原话。':({asked:'患者回答提供了所需信息。',verified:'患者主动提供信息，护生随后核实。',vol:'患者已主动提供该信息，无需重复询问。'})[label];
    }else if(['partial','unknown'].includes(label)){
      status='partial';value=f.value||'';
      reason=(label==='unknown'?'已提问，患者未能提供明确信息。':'资料仍需澄清。')+(why[id]||'');
    }else if(absent){
      status='skip';reason='未设置此项病例事实，不能据此判为漏问。';
    }else if(label==='candidate'){
      reason='已达到追问条件，未识别到针对性提问，请教师复核。'+(why[id]||'');
      if(example&&id==='tech')reason='患者担心操作有误，护生回应了顾虑，尚未追问具体困难。请教师复核。';
    }else if(label==='conflict'){reason=f.note||'前后陈述不一致，需核对原文。';}
    else if(label==='check'){reason='已找到相关提问，回答能否支持本项需复核。';}
    else if(!complete||badTranscript){status='skip';reason='问诊记录不完整，暂不评价。';}
    else reason='未识别到明确证据，需教师对照原文核实。';
    if(copd&&f&&mode!=='closed'&&turns.length&&!clinicalFieldMatches(template,c,custom)){
      context.push(...evidence);evidence=[];
      status='review';value='';reason='本项定义或判读条件已变更，请按新要求复核原话。'
    }
    if(manual&&source!=='document'&&mode!=='closed'&&turns.length&&['ok','partial','miss','review','skip'].includes(manual.status)){
      const hasTurn=marked&&marked.role===role&&!unknownFor(c,marked)&&!noAnswer(marked.a)&&substantiveReply(marked.a)&&!f?.uncertain?.some(e=>e.turn===marked.id&&!f.evidence.some(x=>x.turn===marked.id));
      if(manual.status==='ok'&&!hasTurn){
        warnings.push(name+'需关联来源相符且有明确回答的原话，未采用本次充分判定。');
      }else if(manual.status==='miss'&&(!complete||badTranscript||absent||['off','inaudible','refused'].includes(label))){
        warnings.push(name+'缺少完整可评条件，未采用本次漏问判定。');
      }else{
        status=manual.status;reviewed=true;spoken=false;parts=undefined;information=undefined;
        reason='教师复核'+(String(manual.note??'').trim()?' · '+String(manual.note).trim():'');
        if(hasTurn&&['ok','partial'].includes(status)){
          context.push(...evidence);evidence=[marked.id];value=marked.a;
        }else{
          if(marked)context.push(marked.id);
          if(['skip','miss'].includes(status)){context.push(...evidence);evidence=[];value='';}
          if(status==='review')value='';
        }
      }
    }
    context=sortIds(context).filter(n=>!evidence.includes(n));
    const na=['document','skip'].includes(status);
    const candidate=sortIds([...(f?.asked||[]),...(f?.verified||[]),...matches.map(t=>t.id)]);
    const oral=clinical?.byId.get(id);
    const askedTurns=na||oral?.volunteered?[]:sortIds(candidate.concat(oral?.askedTurns||[],oral?.spoken?oral.evidence:[],oral?.information==='unknown'?oral.evidence:[]));
    const uncertain=information==='unknown'||label==='unknown'||status==='partial'&&!value&&evidence.some(n=>unknownFor(c,byTurn.get(n)));
    if(!information)information=status==='miss'?'absent':status==='partial'&&uncertain?'unknown':
      status==='review'&&!reviewed&&complete&&!badTranscript&&!askedTurns.length&&!evidence.length&&
       (label==='candidate'||oral?.reason?.startsWith('未识别到来源相符'))?'absent':status;
    const ask=na?'na':status==='miss'?'none':askedTurns.length?
      (askedTurns.length>1||f?.verified?.length||evidence.some(i=>i<askedTurns[0])?'follow':'direct'):
      (label==='vol'||oral?.volunteered)&&status==='ok'?'volunteer':information==='absent'?'none':'uncertain';
    return {id,code,name,group,status,reason,value,evidence,context,hint,source,minimum,mode,row,reviewed,spoken,
      ask,askedTurns,information,...(parts?{parts}:{})};
  });
  const rank=r=>keyOrder.includes(r.id)?keyOrder.indexOf(r.id):r.status==='document'?200:100;
  rows.sort((a,b)=>rank(a)-rank(b));
  const out={turns,rows,warnings:uniq(warnings),...(objective?{objective}:{})};
  const blocked=new Set(Object.entries(plan.entries).filter(([,e])=>e.mode==='closed'||(e.source&&e.source!=='patient')).map(([id])=>id));
  // A copied or unrelated template must not fall through to the COPD
  // supplementary-record path just because it has no matching rules.
  const manualOnly=primary||(!copd&&!d&&!!(template?.profile||template?.config));
  assessmentSources.set(out,{registration:givenFields(plan),copd,result,blocked,clinical,manualOnly,complete:complete&&!badTranscript});
  if(session.hybrid){
    WenjiAI.merge(out,session,plan,custom);
    // An invalidated packet is not a successful model run. Recompute only
    // from the current text; do not leave neutral placeholders as results.
    if(!out.hybrid){
      const local=analyze(plan,{...session,hybrid:null},custom);
      local.warnings=uniq([...out.warnings,'当前展示本机依据问答原文重新判读的结果。',...local.warnings]);
      return local
    }
  }
  // A registration field has no interview credit by default. A separate
  // verification explicitly supported by dialogue is still reviewable.
  const given=assessmentSources.get(out).registration;
  for(const r of rows)if(given[r.code]&&given[r.code]!=='不适用'&&!r.reviewed&&!r.evidence.length){
    Object.assign(r,{status:'document',information:'document',reason:'登记资料直接提供，无须为此补问，不计入问诊分母。',value:'',ask:'na',context:[]})
  }
  if(session.external===true)assessmentSources.get(out).registration={};
  // Only rows that the actual report generator can substantiate count as
  // printable. Unscored supplements are never counted as oral achievements.
  const recorded=new Set(assessmentRows(out).filter(r=>!r.supplement).map(r=>r.id));
  for(const r of rows)r.recordable=recorded.has(r.id);
  return out;
}
