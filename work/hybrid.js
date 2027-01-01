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
 function interviewRubric(plan,custom){
  const previous=previousRubric(plan,custom);
  if(plan.importedChart)return previous;
  const definition=S.definition(plan);
  return previous.map(c=>{
   if(c.id==='B01.01'&&c.name==='本次主诉'&&c.minimum===requirements.get(c.name))
    return {...c,minimum:'综合全部问答找本次主要症状及对应时长，不要求专问来意。a 必须同时列出描述症状本身、部位与病程的必要回答轮次，不能只列数字、就医或受伤经过。quote 优先摘含具体症状的连续原话。只有症状无时长判部分。多症状先看新近就诊原因，不能用既往史、手术或确诊时间代替。'};
   return c.minimum?c:{...c,minimum:oralCriteria(definition,c)}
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
 function verified(packet,model,items,turns){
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
    const t=refs.get(n);return hasQuote(t)&&substantiveReply(t.a)&&!nonPatientClaim(t.a)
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
 function bind(plan,session,items){
  return JSON.stringify([RULES_VERSION,plan.id,plan.templateKey,S.definition(plan)?.version,session.raw,session.complete,items])
 }
 function restore(s,h){
  if(h?.schema==='wenji-ai/1'&&good(h.bind,400000)&&good(h.at,32)&&JSON.stringify(h).length<=850000)
    s.hybrid=copyObj(h)
 }
 // Keep the provider's response immutable. Validators may quarantine evidence,
 // never promote a partial judgement to full credit by local keyword rules.
 function audited(packet,items,turns){
  const rubric=new Map(items.map(c=>[c.id,c]));
  return new Map(packet.items.map(m=>{
   const audited=checkOralEvidence(rubric.get(m.id),m,turns);
   return [m.id,audited.state==='conflict'||audited.adjustAttribution===true?audited:m]
  }))
 }
 function decision(m,turns,complete){
  const ids=ns=>uniq(ns).sort((a,b)=>a-b),targeted=['direct','follow'].includes(m.ask);
  const q=ids(m.q),a=ids(m.a),quote=m.quote.trim();
  const record={ask:m.ask,askedTurns:targeted?q:[],evidence:[],context:ids([...q,...a,...(m.rawQ||[])]),
    information:'review',status:'review',value:'',spoken:false,reason:'模型证据需要核实，请对照原话。'};
  const hold=reason=>({...record,reason});
  if(m.state==='conflict'||m.subject==='other')return hold(m.audit||'陈述冲突、对象不明或原话校验未通过。');
  if(targeted!==!!q.length||m.q.length!==q.length||m.a.length!==a.length||
      q.some(n=>!turns[n-1]?.q.trim()))return hold('提问标记与引用轮次不一致。');
  if(m.state==='na'&&!q.length&&!a.length&&!m.value.trim()&&m.ask==='none')
   return {...record,status:'skip',information:'skip',ask:'na',reason:'模型判定本项不适用。请核对触发条件。'};
  if(m.state==='absent'&&m.ask==='none'&&!a.length&&!m.value.trim()){
   if(!complete)return {...record,status:'skip',information:'skip',reason:'记录不完整，不推定漏问。'};
   return {...record,status:'miss',information:'absent',reason:'模型在完整记录中未找到对应提问或主动披露。可由教师核对。'}
  }
  if(targeted&&q.length&&!a.length&&!quote&&!m.value.trim()&&['unknown','absent'].includes(m.state)){
   return {...record,status:'partial',information:'unknown',reason:'已定位提问，未取得有效回答。'}
  }
  if(m.ask==='none'||!a.length||a.some(n=>!turns[n-1]?.a.trim()))return hold('未定位到来源相符的回答。');
  const evidence={...record,evidence:a,context:q.filter(n=>!a.includes(n))};
  if(m.state==='unknown'||(targeted&&m.state==='absent'))
   return {...evidence,status:'partial',information:'unknown',reason:'已有问答，但未获得明确资料。'};
  if(!['ok','partial'].includes(m.state)||m.subject!=='self'||!quote)return hold('缺少有效回答引文或陈述对象不明。');
  const proof=a.map(n=>turns[n-1]).find(t=>t.a.includes(quote)&&substantiveReply(t.a)&&!nonPatientClaim(t.a));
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
   if(parts.every(x=>substantiveReply(x.text)&&!nonPatientClaim(x.text))){
    row.parts=parts;row.value=parts.map(x=>x.text).join('　')
   }
  }
  return row
 }
 function merge(out,session,plan,custom){
  const h=session.hybrid;
  let items=h.scope==='interview'?interviewRubric(plan,custom):rubric(plan,custom);
  // A saved 3.9.3 decision is valid only for its original transcript and checklist.
  // Never relabel a prior result as having been assessed with new requirements.
  const legacy=h.scope==='interview'&&h.bind!==bind(plan,session,items)&&
   h.bind===bind(plan,session,previousRubric(plan,custom));
  if(legacy)items=previousRubric(plan,custom);
  if(h.schema!=='wenji-ai/1'||h.bind!==bind(plan,session,items)){
   out.warnings.push('问答、清单或判读版本已变更。原模型结果已停用，请重新判读。');return
  }
  let first,second;
  try{
   first=verified(h.first,h.first.model,items,out.turns);
   if(h.second){
    const ids=h.second.items.map(i=>i.id);
    second=verified(h.second,h.second.model,items.filter(i=>ids.includes(i.id)),out.turns)
   }
  }catch{out.warnings.push('模型记录未通过校验，请重新判读。');return}
  const checked=audited(first,items,out.turns),rechecked=second&&audited(second,items,out.turns);
  const complete=assessmentSources.get(out)?.complete===true;
  let pending=0;
  for(const r of out.rows){
   const a=checked.get(r.id),b=rechecked?.get(r.id);
   if(!a||r.status==='document'||r.mode==='closed')continue;
   r.ai={first:a,second:b};
   if(r.reviewed||r.status==='skip')continue;
   const vote=decision(a,out.turns,complete);
   if(b){
    const check=decision(b,out.turns,complete);
    if(check.status!==vote.status||check.information!==vote.information){
     Object.assign(vote,{status:'review',information:'review',spoken:false,value:'',reason:'两次判读不一致，请教师核对。'});
     delete vote.parts
    }
   }
   delete r.parts;Object.assign(r,vote);
   if(r.status==='review'&&!isGiven(plan,S.state(plan,r.id)))pending++
  }
  out.hybrid={first,second,pending,legacy,at:h.at,fallback:h.fallback===true};
 }
 function detail(r){
  if(!r.ai)return '';
  return '<section class="wj-evidence"><h4>模型判读与原话</h4>'+[r.ai.first,r.ai.second].filter(Boolean).map((x,i)=>
   '<p><b>'+(i?'复核':'初判')+' · '+esc(stateNames[x.rawState||x.state])+'</b>　'+esc(asks[x.rawAsk||x.ask])+
   ((x.rawQ||x.q).length?' · 提问第 '+(x.rawQ||x.q).join('、')+' 轮':'')+'</p>'+
   (x.quote?'<p>回答第 '+x.a.join('、')+' 轮　“'+esc(x.quote)+'”</p>':'')+'<p>'+esc(x.why)+'</p>'+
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
  const name=h?label(h.first.model)+(h.second?' + '+label(h.second.model):''):'';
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
    if(management&&cfg.review&&cfg.secondary!==cfg.primary){
     const checked=audited(first,items,turns);
     const held=items.filter(i=>!s.manual?.[i.id]&&decision(checked.get(i.id),turns,s.complete&&!parsed.ambiguous).status==='review');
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
 return {main,api,offer,interviewRubric,models,defaultModel,status,configure,run,copd,merge,restore,banner,detail,dialog,clear,rubric,bind}
})();
