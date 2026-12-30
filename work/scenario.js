// Stage a separate disclosure plan. Cancelling the dialogue has no side effects.
const scenario=(()=>{
 const stages={opening:'开场直接说',broad:'问到主题时',direct:'问到本项时',follow:'具体问才说'};
 const levelNotes={basic:'先说主诉，可再说一条症状',standard:'先说主诉，按提问补充细节',advanced:'只问候，具体问到才说细节'};
 const guidance={exam:'按难度回应，不提示下一问。',practice:'问得笼统时给一条线索，仍有困难时示范问法。'};
 const describe=t=>S.lessons[t.mode]+(t.mode==='exam'?' · '+S.difficulty[t.level]:'');
 const picks=(mode,action)=>'<div class="sc-toggle" role="group" aria-label="问诊模式">'+['practice','exam'].map(k=>
  '<button type="button" '+act(action,k)+' aria-pressed="'+(k===mode)+'">'+S.lessons[k]+'</button>').join('')+'</div>';
 function strip(){
  const t=teachingSettings(p().teaching);
  const option=t.mode==='practice'?icon('speech')+'练习引导预览':icon('sliders')+'考试难度 <b>'+S.difficulty[t.level]+'</b>';
  return '<div class="sc-strip"><div class="sc-mode">'+picks(t.mode,'lessonMode')+'<small>'+guidance[t.mode]+'</small></div>'+
   '<button type="button" class="sc-open" aria-haspopup="dialog" '+act('difficulty')+'>'+option+icon('chevron')+'</button></div>'
 }
 function apply(q){
  const t=teachingSettings(q.teaching);
  if(wk().sessions.length){
   const next=makeWork(q);next.custom=copyObj(wk().custom);next.trial=wk().trial;
   next.p.id=newKey();next.p.title=(describe(t)+' · '+q.title).slice(0,100);
   const id='teaching-'+newKey();spaces.set(id,next);caseChange(id,page==='docs'?'docs':'form');
   inform('已另存教学方案，原问诊记录和评价保留在原方案。');return
  }
  // Keep the same plan object so that a cloud draft stays attached.
  Object.assign(p(),{entries:q.entries,teaching:t,updated:Date.now()});
  shut();draw();inform('已更新 AISP 提示词 · '+describe(t))
 }
 function editable(){
  const q=copyObj(p());
  q.teaching=teachingSettings(p().teaching);
  return q
 }
 function setMode(mode){
  if(!Object.hasOwn(S.lessons,mode)||teachingSettings(p().teaching).mode===mode)return;
  if(wk().sessions.length&&!confirm('本方案已有问诊记录。另存一份无记录的教学方案并切换模式？'))return;
  const q=editable();
  S.setLesson(q,mode);apply(q);
  document.querySelector('.sc-strip [data-a="lessonMode"][aria-pressed="true"]')?.focus({preventScroll:true})
 }
 let draft;
 function open(){
  draft={plan:p(),copy:editable()};
  modal('问诊模式与信息披露',
    '<section class="sc-stage"><div class="sc-title" id="scMode"></div>'+
    '<div id="scOverview"></div><div id="scItems"></div></section>',
    btn('close','取消')+btn('scApply',wk().sessions.length?'另存为无记录的方案':'应用设置','check','primary'),'scenario-sheet');
  drawStage(true)
 }
 function quote(q){
  return '<div class="sc-quote"><b>'+(S.speaker(q)==='family'?'家属':'患者')+'开场</b>“'+esc(S.opening(q))+'”</div>'
 }
 function practiceStage(q){
  const hints=S.practiceHints(q),who=S.speaker(q)==='family'?'家属':'患者';
  $('scOverview').innerHTML='<ol class="sc-path">'+
    '<li><b>先给线索</b><small>学生问得笼统时，'+who+'主动讲一条相关经历。</small></li>'+
    '<li><b>再示范问法</b><small>仍不会追问或主动求助时，单独示范一句，等学生来问。</small></li>'+
    '<li><b>停止提示</b><small>学生能明确追问时，'+who+'只回答所问的内容。</small></li></ol>'+
    '<div id="scSummary">'+quote(q)+'</div>';
  if(!hints.length){
   $('scItems').innerHTML='<p class="sc-foot">暂无固定示例。可在问诊清单中勾选口述考点，填写病例事实与练习线索。未配示例的考点由 AISP 根据已开放的事实引导。</p>';return
  }
  const topics=hints.map((h,i)=>[i,wk().custom[h.id]?.name||h.name]);
  $('scItems').innerHTML='<div class="sc-title"><b>本例引导预览</b>'+
    sel('scTopic',topics,0,'预览考点','sc-topic')+'</div>'+
    '<div id="scExample" aria-live="polite"></div>'+
    '<p class="sc-foot">每轮最多提示一个考点。示范问句单独显示，学生需要自己追问。提示本身不算学生已提问。</p>'+
    '<details class="sc-research"><summary>教学设计依据</summary>'+
    '<p>现有研究支持在训练中提供简短反馈。问迹把患者的生活线索和系统的示范问句分开，逐步减少帮助。这个具体顺序仍需通过教学验证。</p>'+
    '<a href="https://www.zghlgl.com/CN/10.3969/j.issn.1672-1756.2026.12.014" target="_blank" rel="noopener noreferrer">中国护理管理 · 64 名规培护士的 AISP 问诊训练</a>'+
    '<a href="https://link.springer.com/article/10.1186/s12912-026-04633-9" target="_blank" rel="noopener noreferrer">BMC Nursing · 65 名护生的即时反馈交叉试验</a>'+
    '<a href="https://mededu.jmir.org/2026/1/e103891" target="_blank" rel="noopener noreferrer">JMIR Medical Education · 针对含糊回答的分步辅导</a></details>';
  function preview(){
   const h=hints[$('scTopic').value]||hints[0];
   $('scExample').innerHTML='<div class="sc-line"><b>'+who+'线索</b><span>'+esc(h.cue)+'</span></div>'+
    '<div class="sc-line sc-sample"><b>【练习提示】</b><span>可以这样问：“'+esc(h.question)+'”</span></div>'
  }
  $('scTopic').addEventListener('change',preview);preview()
 }
 function examStage(q,full){
  const rows=S.disclosureItems(q),t=q.teaching;
  const choices=S.speaker(q)==='family'?{...stages,family:'询问家属时'}:stages;
  $('scOverview').innerHTML='<p>考试时不引导。即使学生停顿、漏问或索要提示，也不示范下一问。</p>'+
    '<div class="sc-title"><b>考试难度</b><small>选择难度将重新设置下方的披露时机。</small></div>'+
    '<div id="scLevels" role="group" aria-label="考试难度">'+Object.entries(levelNotes).map(([k,v])=>
    '<button type="button" class="sc-level" '+act('scLevel',k)+' aria-pressed="'+(k===t.level)+'"><b>'+S.difficulty[k]+'</b><small>'+v+'</small></button>').join('')+'</div>'+
    '<div id="scSummary" aria-live="polite"><div class="sc-count"><strong>'+S.difficulty[t.level]+'</strong>'+Object.keys(choices).filter(k=>k!=='family'||rows.some(c=>c.mode===k)).map(k=>'<span>'+choices[k]+' <b>'+rows.filter(c=>c.mode===k).length+'</b></span>').join('')+'</div>'+
    quote(q)+(rows.some(c=>c.mode==='opening')?'<small>请核对开场白是否提前说出了待追问的细节。完整主诉保留在清单中。</small>':'')+'</div>'+
    '<div class="sc-title"><b>逐项微调</b><small>仅调整当前陈述者的口述资料，不改变查体、病历记录和登记信息。</small></div>';
  if(full)$('scItems').innerHTML=rows.length?rows.map(c=>{
    const trigger=c.when;
    return '<div class="sc-row"><div><b>'+esc(rowName(c))+'</b>'+(c.exam?'':'<small>　背景资料</small>')+'<p>'+esc(S.firstLine(q,c))+'</p>'+
      (trigger?'<small>具体询问条件　'+esc(trigger)+'</small>':'')+'</div>'+
      '<label class="select"><select aria-label="'+esc(rowName(c))+'的披露时机" data-disclose="'+esc(c.id)+'">'+opt(Object.entries(choices),c.mode)+'</select>'+icon('down')+'</label></div>'
  }).join(''):'<p>还没有可调整的口述资料。请先添加症状或病史，并在清单中填写病例事实。</p>';
 }
 function drawStage(full){
  const q=draft.copy,t=q.teaching,focus=document.activeElement?.dataset;
  if(full)$('scMode').innerHTML=picks(t.mode,'scMode')+btn('scReset','撤销本次修改','','link');
  if(t.mode==='practice')practiceStage(q);else examStage(q,full);
  if(['scLevel','scMode','scReset'].includes(focus?.a))$('pop').querySelector('[data-a="'+focus.a+'"][data-v="'+focus.v+'"]')?.focus({preventScroll:true})
 }
 function change(action,value,id){
  if(!draft||p()!==draft.plan||!$('pop').open||!$('scItems'))return;
  const q=draft.copy;
  if(action==='scApply'){apply(q);draft=null;return}
  if(action==='scReset')draft.copy=editable();
  else if(action==='scMode'&&Object.hasOwn(S.lessons,value))S.setLesson(q,value);
  else if(q.teaching.mode!=='exam')return;
  else if(action==='scLevel'&&Object.hasOwn(levelNotes,value))S.setDifficulty(q,value);
  else if(action==='item'&&S.possibleModes(q,S.speaker(q)).includes(value)&&S.disclosureItems(q).some(c=>c.id===id))S.write(q,id,{mode:value});
  else return;
  drawStage(action!=='item')
 }
 return {strip,open,change,setMode,clear(){draft=null}}
})();
