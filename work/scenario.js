// Stage a separate disclosure plan. Cancelling the dialogue has no side effects.
const scenario=(()=>{
 const stages={opening:'开场直接说',broad:'问到主题时',direct:'追问本项时',follow:'具体问才说'};
 const levelNotes={basic:'主诉和一条简短症状可先说',standard:'先说主诉，其余按问题回答',advanced:'先问候，细节需具体询问'};
 const guidance={exam:'只按披露条件作答，不提示下一问。',practice:'护生开场后，患者用一句话帮他接着问。'};
 const tips={exam:'护生只说“您好”时，按设定回应后等待。即使护生停顿，也不提示漏问内容。',practice:'护生只说“您好”时，回应后可接一句“要不要我从刚开始那会儿讲起？”进入正常问答就停止引导。'};
 const picks=(mode,action)=>'<div class="sc-toggle" role="group" aria-label="问诊模式">'+['practice','exam'].map(k=>
  '<button type="button" '+act(action,k)+' aria-pressed="'+(k===mode)+'">'+S.lessons[k]+'</button>').join('')+'</div>';
 function strip(){
  const t=teachingSettings(p().teaching);
  return '<div class="sc-strip"><div class="sc-mode">'+picks(t.mode,'lessonMode')+'<small>'+guidance[t.mode]+'</small></div>'+
   '<button class="sc-open" '+act('difficulty')+'>'+icon('sliders')+'病例难度 <b>'+S.difficulty[t.level]+'</b>'+icon('chevron')+'</button></div>'
 }
 function apply(q){
  const t=teachingSettings(q.teaching);
  if(wk().sessions.length){
   const next=makeWork(q);next.custom=copyObj(wk().custom);next.trial=wk().trial;
   next.p.id=newKey();next.p.title=(S.lessons[t.mode]+' · '+S.difficulty[t.level]+' · '+q.title).slice(0,100);
   const id='teaching-'+newKey();spaces.set(id,next);caseChange(id,page==='docs'?'docs':'form');
   inform('已另存教学方案，原问诊记录和评价保留在原方案。');return
  }
  // Keep the same plan object so that a cloud draft stays attached.
  Object.assign(p(),{entries:q.entries,teaching:t,updated:Date.now()});
  shut();draw();inform('已更新 AISP 提示词 · '+S.lessons[t.mode]+' · '+S.difficulty[t.level])
 }
 function setMode(mode){
  const t=teachingSettings(p().teaching);if(t.mode===mode)return;
  if(wk().sessions.length&&!confirm('本方案已有问诊记录。另存一份无记录的教学方案并切换模式？'))return;
  apply({...p(),teaching:{...t,mode}})
 }
 let draft;
 function open(){
  draft={plan:p(),copy:copyObj(p())};
  draft.copy.teaching=teachingSettings(p().teaching);
  modal('病例难度与问诊模式',
    '<section class="sc-stage"><div id="scMode"></div><div class="sc-title"><b>病例难度</b>'+btn('scReset','恢复本次修改前的设置','','link')+'</div>'+
    '<div id="scLevels"></div><div id="scSummary" aria-live="polite"></div>'+
    '<div class="sc-title"><b>逐项设置</b><small>下方调整仅影响当前陈述者的开放口述资料。</small></div>'+
    '<div id="scItems"></div><p class="sc-foot">一般资料、查体和病历记录等保留原设置。可在问诊清单中编辑事实、具体触发条件和练习线索。</p></section>',
    btn('close','取消')+btn('scApply',wk().sessions.length?'另存为无记录的方案':'应用设置','check','primary'),'scenario-sheet');
  drawStage(true)
 }
 function drawStage(full){
  const q=draft.copy,rows=S.disclosureItems(q),t=q.teaching;
  const focus=document.activeElement?.dataset;
  const choices=S.speaker(q)==='family'?{...stages,family:'询问家属时'}:stages;
  $('scMode').innerHTML='<div class="sc-title"><b>问诊模式</b>'+picks(t.mode,'scMode')+'</div><p>'+tips[t.mode]+'</p>';
  $('scLevels').innerHTML=Object.entries(levelNotes).map(([k,v])=>
    '<button class="sc-level" '+act('scLevel',k)+' aria-pressed="'+(k===t.level)+'"><b>'+S.difficulty[k]+'</b><small>'+v+'</small></button>').join('');
  $('scSummary').innerHTML='<div class="sc-count"><strong>'+S.difficulty[t.level]+'</strong>'+Object.keys(choices).filter(k=>k!=='family'||rows.some(c=>c.mode===k)).map(k=>'<span>'+choices[k]+' <b>'+rows.filter(c=>c.mode===k).length+'</b></span>').join('')+'</div>'+
    '<div class="sc-quote"><b>'+(S.speaker(q)==='family'?'家属':'患者')+'开场</b>“'+esc(S.opening(q))+'”</div>'+
    (rows.some(c=>c.mode==='opening')?'<small>主诉可能仅摘取首句，原文保留在清单中。请核对开场白是否提前说出了待追问的细节。</small>':'');
  if(full)$('scItems').innerHTML=rows.length?rows.map(c=>{
    const trigger=c.when;
    return '<div class="sc-row"><div><b>'+esc(rowName(c))+'</b>'+(c.exam?'':'<small>　背景资料</small>')+'<p>'+esc(S.firstLine(q,c))+'</p>'+
      (trigger?'<small>具体询问条件　'+esc(trigger)+'</small>':'')+'</div>'+
      '<label class="select"><select aria-label="'+esc(rowName(c))+'的披露时机" data-disclose="'+esc(c.id)+'">'+opt(Object.entries(choices),c.mode)+'</select>'+icon('down')+'</label></div>'
  }).join(''):'<p>还没有可调整的口述资料。请先添加症状或病史，并在清单中填写病例事实。</p>';
  if(['scLevel','scMode'].includes(focus?.a))$('pop').querySelector('[data-a="'+focus.a+'"][data-v="'+focus.v+'"]')?.focus({preventScroll:true})
 }
 function change(action,value,id){
  if(!draft||p()!==draft.plan||!$('pop').open||!$('scItems'))return;
  const q=draft.copy;
  if(action==='scApply'){apply(q);draft=null;return}
  if(action==='scReset'){draft.copy=copyObj(p());draft.copy.teaching=teachingSettings(p().teaching)}
  if(action==='scLevel')S.setDifficulty(q,value);
  if(action==='scMode')q.teaching.mode=value;
  if(action==='item'&&S.possibleModes(q,S.speaker(q)).includes(value)&&S.disclosureItems(q).some(c=>c.id===id))S.write(q,id,{mode:value});
  drawStage(action==='scLevel'||action==='scReset')
 }
 return {strip,open,change,setMode,clear(){draft=null}}
})();
