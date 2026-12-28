// Paid inference is always an explicit, authenticated request on the main site.
// No fetch at import / redraw. Only the typed transcript and the oral rubric travel.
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
 const pilot=()=>main()&&adminUI.identity().active;
 const fail=m=>{throw Error(m)};
 async function api(path,data={}){
  if(!main())fail('请在问迹主站使用模型服务。');
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),16000);
  try{
   const r=await fetch('/_wenji/admin/ai/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','X-Wenji':'admin-v1'},body:JSON.stringify(data),signal:ctl.signal});
   const x=await r.json().catch(()=>null);
   if(!r.ok||!x||x.error)throw Object.assign(Error(x?.error||'模型服务不可用，请查看主站模型管理。'),{status:r.status});
   return x
  }finally{clearTimeout(timer)}
 }
 const status=()=>api('status');
 const configure=fields=>api('config',fields);
 function rubric(plan,custom){
  return S.active(plan).filter(c=>c.exam&&c.mode!=='closed'&&c.source!=='document')
   .map(c=>({id:c.id,name:custom?.[c.id]?.name||c.name,source:c.source,minimum:c.minimum||'',when:c.when||''}))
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
 async function run(model,items,turns){
  if(!label(model))fail('请核对后台模型配置。');
  items=items.map(({id,name,source,minimum,when})=>({id,name,source,minimum,when}));
  turns=onlyTurns(turns);
  checkFields(items,turns);
  const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  let result=await api('run',{model,items,turns,requestId});
  if(result.job){
   const job=result.job,until=Date.now()+185000;
   do{
    await new Promise(resolve=>setTimeout(resolve,1250));
    if(Date.now()>until)fail('判读超时，请在模型管理核对用量。不会自动重发。');
    result=await api('result',{job})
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
 // A stored review is never allowed to create an automatic positive or a missed mark.
 function bind(plan,session,items){
  return JSON.stringify([RULES_VERSION,plan.id,plan.templateKey,S.definition(plan)?.version,session.raw,session.complete,items])
 }
 function restore(s,h){
  if(h?.schema==='wenji-ai/1'&&good(h.bind,400000)&&good(h.at,32)&&JSON.stringify(h).length<=850000)
    s.hybrid=copyObj(h)
 }
 function suspect(r,m,turns){
  if(!r||!m||r.reviewed||r.status==='skip'||r.status==='document')return false;
  if(r.status!=='ok'||m.state!=='ok'||m.subject!=='self')return true;
  return !r.evidence.some(i=>m.a.includes(i)&&turns[i-1]?.a.includes(m.quote))
 }
 // Always audit a copy. Session snapshots and the benchmark retain the verified
 // provider output, so local reinterpretation never becomes provider evidence.
 function audited(packet,items,turns){
  const rubric=new Map(items.map(c=>[c.id,c]));
  return new Map(packet.items.map(m=>[m.id,checkOralEvidence(rubric.get(m.id),m,turns)]))
 }
 // A quotation from the chief complaint can precede the two targeted
 // questions. Count it only as context. The recorded evidence remains the
 // independently matched, verbatim replies for this specific criterion.
 function combinedAgreement(r,m,turns){
  if(r.status!=='ok'||r.parts?.length!==2||m.state!=='ok'||m.subject!=='self'||!m.quote.trim())return false;
  if(!r.evidence.every(n=>m.q.includes(n)&&m.a.includes(n)))return false;
  return m.a.some(n=>{
   const t=turns[n-1];
   return n<r.evidence[0]&&openingQuestion(t.q)&&t.a.includes(m.quote)&&compatibleReply(r,t)&&!unknownFor(r,t)
  })
 }
 function separateEvidence(r,models,out){
  // A prompt citation is not a response and does not authorize printing.
  // Preserve the local question act when a provider omits its citations.
  const all=ns=>uniq(ns).sort((x,y)=>x-y);
  const cited=models.filter(m=>m.subject!=='other'&&!['na','conflict','absent'].includes(m.state));
  const agreeing=cited.filter(m=>m.a.some(n=>r.evidence.includes(n)));
  const questions=agreeing.filter(m=>['direct','follow'].includes(m.ask)).flatMap(m=>m.q)
   .filter(n=>r.evidence.includes(n)&&!openingQuestion(out.turns[n-1].q));
  if(questions.length&&r.ask!=='volunteer'){
   r.askedTurns=all([...r.askedTurns,...questions]);
   if(r.ask!=='follow')r.ask=r.askedTurns.length>1||agreeing.some(m=>m.ask==='follow')?'follow':'direct'
  }
  if(models.every(m=>!suspect(r,m,out.turns)||combinedAgreement(r,m,out.turns)))return;
  // Uncertainty remains evidence of a question, including when an external
  // classifier treats the same negative/uncertain sentence as sufficient.
  if(r.information==='unknown'&&!r.value&&r.evidence.length){
   r.status='partial';return
  }
  if(r.status==='partial'&&!r.value&&models.every(m=>['partial','unknown'].includes(m.state)&&m.subject!=='other'))return;
  // Agreement that a literal reply covers only part of a requirement.
  // The print path still needs a separately grounded value for this row.
  if(r.status==='partial'&&r.spoken&&r.value&&models.every(m=>m.state==='partial'&&m.subject==='self'&&m.quote.trim()&&
    r.evidence.some(n=>m.a.includes(n)&&out.turns[n-1].a.includes(m.quote))))return;
  const missing=r.information==='absent'&&!r.askedTurns.length&&assessmentSources.get(out)?.complete&&
    models.every(m=>m.state==='absent'&&m.ask==='none'&&!m.q.length&&!m.a.length);
  r.context=all([...r.context,...r.evidence]);
  r.status='review';r.evidence=[];r.value='';r.spoken=false;delete r.parts;
  r.information=missing?'absent':'review';
  if(!r.askedTurns.length)r.ask=missing?'none':'uncertain';
  r.reason=missing?'完整问答中未定位到该项，需教师核实是否漏问。':'请对照本次问答原文核实，模型建议尚未计分或写入病历。'
 }
 function merge(out,session,plan,custom){
  const h=session.hybrid,items=rubric(plan,custom);
  if(h.bind!==bind(plan,session,items)){
   out.warnings.push('问答或清单已变更，先前的模型结果已停用。');return
  }
  let first,second;
  try{
   first=verified(h.first,h.first.model,items,out.turns);
   if(h.second){
    const ids=h.second.items.map(i=>i.id);
    second=verified(h.second,h.second.model,items.filter(i=>ids.includes(i.id)),out.turns)
   }
  }catch{out.warnings.push('模型记录无法通过证据校验，已使用本地规则。');return}
  const checked=audited(first,items,out.turns),rechecked=second&&audited(second,items,out.turns);
  let pending=0;
  for(const r of out.rows){
   const a=checked.get(r.id),b=rechecked?.get(r.id);
   if(!a)continue;
   r.ai={first:a,second:b,initial:r.status};
   if(r.reviewed||r.status==='skip'||r.status==='document')continue;
   r.context=uniq([...r.context,...[a,b].filter(Boolean).flatMap(x=>[...x.q,...(x.rawQ||[]),...x.a])]).filter(n=>!r.evidence.includes(n)).sort((x,y)=>x-y);
   separateEvidence(r,[a,b].filter(Boolean),out);
   if(r.status==='review')pending++
  }
  out.hybrid={first,second,pending,at:h.at,fallback:h.fallback===true};
 }
 function detail(r){
  if(!r.ai)return '';
  return '<section class="wj-evidence"><h4>模型建议 · 仅供复核</h4>'+[r.ai.first,r.ai.second].filter(Boolean).map((x,i)=>
   '<p><b>'+(i?'复核':'初判')+' · '+esc(stateNames[x.rawState||x.state])+'</b>　'+esc(asks[x.rawAsk||x.ask])+
   ((x.rawQ||x.q).length?' · 提问第 '+(x.rawQ||x.q).join('、')+' 轮':'')+'</p>'+
   (x.quote?'<p>回答第 '+x.a.join('、')+' 轮　“'+esc(x.quote)+'”</p>':'')+'<p>'+esc(x.why)+'</p>'+
   (x.audit?'<p><b>本机核对 · '+esc(stateNames[x.state])+' · '+esc(asks[x.ask])+'</b>　'+esc(x.audit)+'</p>':'')).join('')+'</section>'
 }
 function banner(s,out){
  const active=pilot()&&!wk().demo;
  if(!s.hybrid&&!active)return '';
  const h=out.hybrid;
  const title=h?'混合判读 · '+label(h.first.model)+(h.second?' + '+label(h.second.model):''):'本地规则判读';
  let text=h?('需人工核对 '+h.pending+' 项 · 本次估算 ¥'+(h.first.cost+(h.second?.cost||0)).toFixed(5)+(h.fallback?' · 复核模型未完成，分歧项留给教师。':'')):'默认只在本机处理。';
  if(s.hybrid&&!h)text+=' 已停用旧判读。';
  return '<section class="wj-hybrid between wrap"><div><strong>'+esc(title)+'</strong><p>'+esc(text)+'</p></div><div class="row wrap">'+
    (h&&h.pending?btn('status','核对原话','lineList','','review'):'')+(s.hybrid?btn('aiClear','恢复本地判读','','link'):'')+
    (active?btn('hybrid',h?'重新判读':'混合判读','activity','soft'):'')+'</div></section>'
 }
 function clear(){
  if(cur()?.hybrid&&confirm('清除本次模型判读并恢复本地结果？教师复核意见会保留。')){
   delete cur().hybrid;
   if(typeof visitStats!=='undefined')visitStats.update?.(cur());
   draw()
  }
 }
 let busy=false;
 async function dialog(){
  if(!pilot()||wk().demo||!cur()||busy)return;
  const w=wk(),s=cur(),plan=w.p,items=rubric(plan,w.custom),binding=bind(plan,s,items);
  const source=analyze(plan,{...s,hybrid:null},w.custom),turns=onlyTurns(source.turns);
  const current=()=>cur()===s&&wk()===w&&plan===w.p&&pilot()&&binding===bind(plan,s,rubric(plan,w.custom));
  checkFields(items,turns);
  const cfg={primary:defaultModel,...await status()};
  if(!current())return;
  if(!cfg.enabled||!cfg.configured)fail('模型服务未启用，请在主站「模型管理」中核对配置。');
  modal('混合判读 · 模拟教学',
   '<p><b>'+esc(s.title)+'</b>　'+turns.length+' 轮问答 · '+items.length+' 个口述考点</p>'+
   '<p>经问迹首尔服务器向阿里云百炼北京地域发送本次问答和清单。请移除真实姓名、住址、联系方式及其他身份信息。仅限模拟问诊。</p>'+
   '<p>初判使用 '+esc(label(cfg.primary))+(cfg.review?'。存在分歧时会再用 '+esc(label(cfg.secondary))+' 核对相关考点，第二次也会发送完整对话。':'。')+'按实际用量计费。关闭弹窗不会撤销已提交的调用。</p>'+
   '<details><summary>核对拟发送的完整内容</summary><pre class="wj-send">'+esc(JSON.stringify({items,turns},null,2))+'</pre></details>'+
   '<label class="check"><input id="wjAIConsent" type="checkbox">已核实为脱敏模拟资料，同意发送并按上述方式计费。</label><p role="status" id="wjAIStatus"></p>',
   btn('close','取消')+'<button type="button" class="btn primary" disabled id="wjAIRun">确认判读</button>');
  const ok=$('wjAIConsent'),go=$('wjAIRun'),msg=$('wjAIStatus');
  ok.onchange=()=>go.disabled=!ok.checked||busy;
  go.onclick=async()=>{
   if(busy||!ok.checked||!current())return;
   busy=true;go.disabled=ok.disabled=true;msg.textContent='初判中，请稍候…';
   try{
    const first=await run(cfg.primary,items,turns);
    const checked=audited(first,items,turns);
    const held=items.filter(i=>suspect(source.rows.find(r=>r.id===i.id),checked.get(i.id),turns));
    const data={schema:'wenji-ai/1',bind:binding,first,at:new Date().toISOString()};
    if(held.length&&cfg.review&&cfg.primary!==cfg.secondary&&current()&&!go.isConnected)data.fallback=true;
    if(held.length&&cfg.review&&cfg.primary!==cfg.secondary&&current()&&go.isConnected){
     msg.textContent='正在复核 '+held.length+' 个考点…';
     try{data.second=await run(cfg.secondary,held,turns)}catch{data.fallback=true}
    }
    if(!current())return;
    s.hybrid=data;
    if(typeof visitStats!=='undefined')visitStats.update?.(s);
    if(go.isConnected)shut();draw();inform('判读完成。分歧项请按原文复核。')
   }catch(e){msg.textContent='未替换原有结果。'+e.message;if(!go.isConnected)inform('本次判读未完成，已保留原结果。')}
   finally{busy=false}
  }
 }
 return {models,defaultModel,status,configure,run,copd,merge,restore,banner,detail,dialog,clear,rubric,bind}
})();
