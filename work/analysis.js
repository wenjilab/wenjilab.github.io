// 使用现有清单及话轮分析器。模拟病例事实只参与可评性检查，不作为护生取得的回答。
function analyze(plan,session={}) {
  const selected=Studio.active(plan).filter(c=>c.exam),raw=String(session.raw??'').trim();
  const {turns,ambiguous}=raw?Transcript.parseText(raw):{turns:[],ambiguous:false};
  const warnings=[],complete=session.complete===true&&turns.length>0;
  const copd=plan.kind==='copd', enabled=selected.map(c=>c.id);
  const cfg={enabled,complete,original:false,ambiguous,explicitHome:true};
  const result=copd&&turns.length?extract(turns,false,cfg):null;
  const votes=new Map(result?evaluate(result,cfg).map(x=>[x.key,x]):[]);
  const byTurn=new Map(turns.map(t=>[t.id,t]));
  const order={'咳痰':['sput','color','texture','amount','ease'],'气促':['exert','limit'],'吸烟史':['smoke','packs','years'],'吸入用药':['drug','freq','tech'],'居家氧疗':['home','hours']};
  const keyOrder=Object.values(order).flat(),groupOf=key=>Object.keys(order).find(k=>order[k].includes(key));
  const sortIds=ns=>uniq(ns.filter(n=>byTurn.has(n))).sort((a,b)=>a-b);
  const codeTurns=new Map();
  for(const t of turns){
    const codes=t.q.match(/[A-R]\d{2}\.\d{2}/g)||[];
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
  if(!copd&&turns.length)warnings.push('本专科仅按单个清单编号定位提问。请教师核对回答和资料来源后判定。');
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
    let status='review',value='',reason='',hint=hints[id]||minimum||'对照本项要求，结合原话复核。';
    let label=z?.state||f?.status;
    const absent=!c.value&&!(example&&c.trial);
    if(source==='document'){
      status='document';reason='需要独立核对病历或查体资料，不纳入问诊统计。';context=[];evidence=[];
    }else if(mode==='closed'){
      status='skip';reason='本方案未开放此项。';context=[];evidence=[];
    }else if(!turns.length){
      status='skip';reason='尚无问答可供核对。';
    }else if(!f){
      context=matches.map(t=>t.id);
      if(absent) {status='skip';reason='病例事实尚未设定，需教师核对。'}
      else if(!complete&&!matches.length){status='skip';reason='问诊片段中未定位到本项，暂不评价。';}
      else reason=matches.length?'已按清单编号定位，需教师核对回答是否达到要求。':'未按清单编号定位，请教师核对问答原文。';
    }else if(['off','cannot','inaudible','refused','outside'].includes(label)){
      status='skip';
      reason=({off:'本次未触发该项追问条件。',cannot:'现有记录不足以判断是否漏问。',inaudible:'录音或转写缺失，暂不评价。',refused:'患者拒答，暂不评价。'})[label]||'未纳入当前判定范围。';
    }else if(['asked','verified','vol'].includes(label)&&f.value&&evidence.length){
      status='ok';value=f.value;
      reason=({asked:'患者回答提供了所需信息。',verified:'患者主动提供信息，护生随后核实。',vol:'患者已主动提供该信息，无需重复询问。'})[label];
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
    const newTrigger=Object.hasOwn(plan.entries[id]||{},'when')&&c.when!==(c.item.trigger||c.trial?.trigger||'');
    if(!['document','skip'].includes(status)&&c.trial&&(c.minimum!==c.trial.minimum||newTrigger)){
      status='review';value='';reason='最低信息要求或追问条件已修改，请依据新标准核对原话。'
    }
    if(manual&&source!=='document'&&mode!=='closed'&&turns.length&&['ok','partial','miss','review','skip'].includes(manual.status)){
      const hasTurn=marked&&marked.role===role&&!noAnswer(marked.a);
      if(manual.status==='ok'&&!hasTurn){
        warnings.push(name+'需关联来源相符且有回答的原话，未采用本次充分判定。');
      }else if(manual.status==='miss'&&(!complete||badTranscript||absent||['off','inaudible','refused'].includes(label))){
        warnings.push(name+'缺少完整可评条件，未采用本次漏问判定。');
      }else{
        status=manual.status;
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
    return {id,code,name,group,status,reason,value,evidence,context,hint,source,minimum,mode,row};
  });
  const rank=r=>keyOrder.includes(r.id)?keyOrder.indexOf(r.id):r.status==='document'?200:100;
  rows.sort((a,b)=>rank(a)-rank(b));
  return {turns,rows,warnings:uniq(warnings)};
}
