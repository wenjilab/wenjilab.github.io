// The sidebar is a tab-scoped list of IDs. Only IndexedDB holds the plans.
const editingKey=(online?'wenji':'wenji-offline')+'-editing-1';
let editingIds=[],editingExpanded=false;
const editingChecks=new Set();
try{
 const ids=JSON.parse(sessionStorage.getItem(editingKey));
 if(Array.isArray(ids))editingIds=[...new Set(ids.filter(x=>typeof x==='string'))]
}catch{/* Session storage is optional. */}
function storeEditing(){
 try{
  if(editingIds.length)sessionStorage.setItem(editingKey,JSON.stringify(editingIds));
  else sessionStorage.removeItem(editingKey)
 }catch{}
}
function pruneEditingList(ids){
 const drop=new Set(ids);
 editingIds=editingIds.filter(id=>!drop.has(id));
 for(const id of drop)editingChecks.delete(id);
 storeEditing()
}
function rememberEditing(){
 const old=editingIds.filter(id=>spaces.get(id)?.demo!==false);
 if(old.length)pruneEditingList(old);
 if(wk().demo||!['form','docs'].includes(page))return;
 if(editingIds[0]!==activeId){
  editingIds=[activeId,...editingIds.filter(k=>k!==activeId)];storeEditing()
 }
}
function selectEditing(id,checked){
 const all=editingIds.length===editingChecks.size;
 if(id){if(checked)editingChecks.add(id);else editingChecks.delete(id)}
 else{editingChecks.clear();if(!all)for(const key of editingIds)editingChecks.add(key)}
 if(!id)for(const box of document.querySelectorAll('input[data-editing]'))box.checked=editingChecks.has(box.dataset.editing);
 $('editingSelect').textContent=editingChecks.size===editingIds.length?'取消全选':'全选';
 $('editingClearText').textContent=editingChecks.size?'清除所选（'+editingChecks.size+'）':'清空列表'
}
function clearEditing(){
 const ids=editingChecks.size?[...editingChecks]:[...editingIds];
 if(!ids.length||!confirm('从本次编辑列表移除 '+ids.length+' 份病历？仅清理列表，不会删除本地存档、问诊记录或评分。'))return;
 pruneEditingList(ids);
 if(ids.includes(activeId)&&['form','docs'].includes(page))goto('home');
 else sidebar();
 inform('已移除 '+ids.length+' 份病历，本地存档保留。')
}
function toggleEditing(){
 editingExpanded=!editingExpanded;
 const button=$('editingToggle');button.setAttribute('aria-expanded',String(editingExpanded));
 $('editingPane').classList.toggle('expanded',editingExpanded)
}
function resumeEditing(id){
 if(!spaces.has(id))return;
 editingExpanded=false;
 if(localArchive.hasDraft(id)){localArchive.resumeDraft(id);return}
 caseChange(id,'form')
}
function continueRecent(){
 const id=recentEditing();
 if(id)resumeEditing(id);else goto('cases')
}
function recentEditing(){
 const list=localArchive.list();
 return list.some(([id])=>id===activeId)?activeId:list[0]?.[0]
}
function editingSidebar(){
 const n=editingIds.length,chosen=editingChecks.size;
 const rows=editingIds.map(id=>{
  const w=spaces.get(id),title=w.p.title,selected=id===activeId&&['form','docs','results','data'].includes(page);
  const who=profileName(w.p);
  const sub=localArchive.hasDraft(id)?'有待确认的草稿':(who?who+' · ':'')+(displayChief(w.p)||w.p.department||'自建病历');
  return '<div class="editing-row'+(selected?' is-current':'')+'">'+
    '<input type="checkbox" data-editing="'+esc(id)+'" aria-label="选择病历 '+esc(title)+'" '+(editingChecks.has(id)?'checked':'')+'>'+
    '<button '+act('resumeEditing',id)+' title="'+esc(title+' · '+sub)+'" '+(selected?'aria-current="true"':'')+'>'+
    '<b>'+esc(title)+'</b><small>'+esc(sub)+'</small></button></div>'
 }).join('');
 return recentPanel('Editing',editingExpanded,n,chosen,rows)
}
glyphs.clearList='<path d="M3 5h17M3 11h10M3 17h8m5-2 5 5m0-5-5 5"/>';
glyphs.launch='<path d="M5 19 19 5M6 5h13v13"/>';
glyphs.shield='<path d="m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m8.7 11.7 2.4 2.4 4.6-4.7"/>';
const markSvg=/*BRAND_MARK*/;
function brandMark(){return markSvg}
const welcomeArt=/*WELCOME_ART*/;
const welcomeSteps=[
 ['folder','准备病历','选择病例、导入或自建','从病例库选择教学病例，或点击“导入病历”，粘贴脱敏病历或打开 TXT 文件。对照原文调整匹配的考点、内容与资料来源，确认后生成独立清单。也可以自行新建病历。'],
 ['sliders','配置问诊清单','设置考点与披露规则','在清单中勾选考点，点击条目编辑病例事实、信息来源和披露时机。确认最低信息要求，再保存条目。'],
 ['pages','生成患者提示词','复制到 AISP 开展问诊','在“病历与提示词”中核对患者提示词，复制到 AISP 问诊平台。问诊结束后，回到“问诊评价”导入对话文本，即可回看问答证据、图表和逐项评价。']
];
function welcomeGuide(index){
 const [,title,,body]=welcomeSteps[index],hasWork=!!recentEditing();
 modal('第 '+(index+1)+' 步 · '+title,guideContent(body),
  (!index?btn('chartPaste','导入病历','clipboard'):btn('close','返回'))+(index&&hasWork?index===1?btn('continueRecent','继续编辑','pen','primary'):btn('phase','查看提示词','pages','primary','docs'):btn('nav','选择病例','folder','primary','cases')))
}
const ratingSteps=[
 ['speech','导入问诊对话','粘贴问答或导入 TXT','先核对病历和考点，再粘贴脱敏的 AISP 对话，或批量导入 UTF-8 编码的 TXT 文件。每行标明说话人。仅在确认问答完整后勾选完整问诊。'],
 ['chart','查看评价结果','查看充分率与问诊轨迹','点击左侧问诊记录，查看资料充分率和各主题的分布。沿话轮轨迹回看原始问答，结合关系网络梳理追问过程。尚未判读的条目需人工复核。'],
 ['focus','复核与打印','核对问答，打印评估单','在考点明细中核对问答，关联原文并复核判定。进入“病历打印”，补录有回答依据的未计分资料，打印或另存为 PDF。问诊片段不足以认定漏问。']
];
function guideContent(body){
 return '<div class="guide-content"><p>'+esc(body)+'</p><div aria-hidden="true">'+welcomeArt+'</div></div>'
}
function ratingGuide(index){
 const [,title,,body]=ratingSteps[index],key=recentRating();
 const next=index===0?btn('nav','导入问诊文本','upload','primary','data'):key?
  btn('resumeRating','打开最近评价','chart','primary',key):btn('demo','查看评价示例','chart','primary');
 modal('第 '+(index+1)+' 步 · '+title,guideContent(body),btn('close','返回')+next)
}
function welcomePage(){
 const recent=recentEditing(),draft=recent&&localArchive.hasDraft(recent);
 const tools=recent?btn('continueRecent',draft?'恢复草稿':'继续编辑','clock','resume-work'):'';
 const actions=btn('nav','病例库','folder','primary','cases')+btn('chartPaste','导入病历','clipboard')+btn('create','自建病历','plus');
 return landing(false,tools,actions)
}
function evaluationHome(){
 const tools=recentRating()?btn('continueRating','继续评价','clock','resume-work'):'';
 const actions=btn('nav','导入问诊文本','upload','primary','data')+btn('demo','查看评价示例','chart');
 return landing(true,tools,actions)
}
function landing(rating,tools,actions){
 const title=rating?'问诊评价':'病历编制',steps=rating?ratingSteps:welcomeSteps;
 // Only the online authoring home exposes this entry. The mirror never accepts credentials.
 const management=online&&location.hostname==='wenjilab.com'&&!rating&&page==='home'
  ?'<a class="maintenance-link" href="'+esc(siteRoot+'admin')+'">管理员维护</a>':'';
 const hint=rating?'搜索问诊记录或病历名':'搜索专科、诊断或主诉';
 const info=rating?'请使用脱敏的模拟问诊资料。问诊记录与评价结果保存在本机。':'每 5 分钟自动保存编辑中的病历，数据仅保存在本机。';
 return `<section class="welcome ${rating?'welcome-evaluation':'welcome-author'}">
 <header class="top site-head"><div class="site-title">${classroom.sideButton()}<div class="heading"><h1>${title}${online?'':'<span class="trial-note">离线版</span>'}</h1></div></div>
 <div class="row controls">${tools+(rating?btn('plans','切换方案','swap','header-link'):btn('localData','打开方案','folder','header-link'))+classroom.buttons()}</div></header>
 <section class="welcome-hero">
 <div class="welcome-sky" aria-hidden="true">${traceArt(rating)}</div>
 <h2 class="wordmark" aria-label="问迹 WENJI">${brandMark()}<span>问迹<small lang="en">WENJI</small></span></h2>
 <p class="brand-line">让每一次问诊，都有迹可循。</p>
 <div class="welcome-search" role="search">
 <div class="welcome-box">${icon('search')}<input id="welcomeSearch" type="search" role="combobox" aria-controls="welcomeResults" aria-autocomplete="list" aria-expanded="false" aria-label="${hint}" placeholder="${hint}" autocomplete="off" spellcheck="false" enterkeyhint="search" aria-keyshortcuts="/" maxlength="100">
 <button type="button" id="welcomeFind" aria-label="${rating?'查找问诊记录':'查找病历'}" title="搜索">${icon('arrowRight')}</button></div>
 <div id="welcomePopup" hidden><div id="welcomeCount" role="status"></div><div id="welcomeResults" aria-label="搜索结果" role="listbox"></div></div>
 </div>
 <div class="welcome-actions">${actions}</div>
 </section>
 <section class="welcome-steps"><div class="between"><h2>${rating?'问诊评价':'病历编制'}流程</h2>${rating?btn('theory','评价依据','book','link'):btn('demo','查看评价示例','chart','link')}</div>
 <div class="welcome-grid">${steps.map(([ic,label,detail],i)=>`<button class="welcome-step" ${act(rating?'ratingGuide':'guide',i)}>
 <span class="welcome-step-icon">${icon(ic)}</span><span class="guide-label"><strong>${label}</strong><small>${detail}</small></span>${icon('chevron')}</button>`).join('')}</div>
 </section>
 <div class="welcome-info">${icon('shield')}<span>${info}</span>${management}
 </div>
 </section>`
}
// The traces are decorative, never patient data. Keep the centre clear for the brand and search.
function traceArt(rating){
 const paths=Array.from({length:16},(_,i)=>{
  const y=342+6*i;
  return `<path d="M-12 ${y} C120 ${210+i*12} 230 ${525-i*5} 455 ${436+i*4} S780 ${379+i*13} 956 ${346+i*8} S1110 ${240+i*14} 1220 ${274+i*8}"/>`
 }).join('');
 const signal=rating?
  '<path d="M0 187H55L95 155L134 180L186 126L224 158H278M925 168H994L1043 132L1086 163L1140 107H1200"/><circle cx="95" cy="155" r="5"/><circle cx="134" cy="180" r="5"/><circle cx="186" cy="126" r="6"/><circle cx="1043" cy="132" r="6"/><circle cx="1086" cy="163" r="5"/><circle cx="1140" cy="107" r="6"/>':
  '<path d="M0 171H57Q65 171 70 164T84 164Q88 171 96 171H114L125 189 140 112 157 213 170 171H190Q200 171 209 157T230 157Q237 171 255 171H309M890 151H943Q951 151 957 145T969 145Q975 151 981 151H1007L1017 165 1030 107 1048 193 1060 151H1083Q1092 151 1099 141T1119 141Q1127 151 1135 151H1200"/><circle cx="57" cy="171" r="5"/><circle cx="1135" cy="151" r="5"/>';
 return `<svg class="sky-ribbons" viewBox="0 250 1200 230" preserveAspectRatio="none" fill="none" stroke="currentColor">${paths}</svg>
 <svg class="sky-signal" viewBox="0 70 1200 180" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round" stroke-width="2">${signal}</svg>`
}
// Search the local catalogue and user-assigned titles only. No URL or search history.
function welcomeMatches(rating,query){
 const items=[];
 for(const [id,w] of localArchive.list()){
  const plan=w.p,who=profileName(plan);
  if(rating){
   for(const s of w.sessions){
    if(!s.included)continue;
    items.push(['resumeRating',ratingKey(id,s.id),s.title||'未命名问诊',[who,plan.title].filter(Boolean).join(' · '),'chart',
      CaseSearch.rank(query,[s.title,plan.title,who],[plan.department])])
   }
  }else{
   items.push(['resumeEditing',id,plan.title,[who,localArchive.hasDraft(id)?'本机草稿':'本机病历'].filter(Boolean).join(' · '),'pen',
     CaseSearch.rank(query,[plan.title,who],[plan.department,displayChief(plan)])])
  }
 }
 if(!rating)for(const d of S.templates.values()){
  items.push(['setup',d.id,d.dx,d.dept,'folder',N.rank(d,query)])
 }
 return CaseSearch.ranked(items,item=>item[5])
}
function hideWelcomeMatches(){
 const box=$('welcomePopup');
 if(!box||box.hidden)return;
 box.hidden=true;$('welcomeResults').textContent='';
 $('welcomeSearch').setAttribute('aria-expanded','false');
 $('welcomeSearch').removeAttribute('aria-activedescendant')
}
function showWelcomeMatches(allowEmpty=false){
 const input=$('welcomeSearch');
 if(!input||!allowEmpty&&!input.value.trim())return hideWelcomeMatches();
 const rating=page==='evalHome',items=welcomeMatches(rating,input.value);
 const none=rating?(input.value.trim()?'未找到匹配的问诊记录，请更换关键词。':'本机还没有纳入评价的问诊记录。可先导入文本或查看示例。'):'未找到匹配的病例，请更换关键词。';
 $('welcomeCount').textContent=items.length?(rating?'已纳入的问诊记录':'病历与病例模板')+' · '+items.length:none;
 $('welcomeResults').innerHTML=items.map(([action,id,title,sub,ic],i)=>
  `<button type="button" role="option" aria-selected="false" id="suggest-${i}" tabindex="-1" ${act(action,id)}>${icon(ic)}<span>${esc(title)}</span><small>${esc(action==='setup'?sub+' · '+publisherLabel(S.templates.get(id)):sub)}</small></button>`
 ).join('');
 input.removeAttribute('aria-activedescendant');
 $('welcomePopup').hidden=false;input.setAttribute('aria-expanded','true')
}
function searchKeys(e){
 if(e.target.id!=='welcomeSearch'||e.isComposing||e.keyCode===229)return;
 if(e.key==='Escape'&&!$('welcomePopup').hidden){e.preventDefault();hideWelcomeMatches();return}
 if(!['Enter','ArrowDown','ArrowUp'].includes(e.key))return;
 e.preventDefault();
 if($('welcomePopup').hidden)showWelcomeMatches(true);
 const options=Array.from($('welcomeResults').children);
 if(!options.length)return;
 const old=options.findIndex(el=>el.getAttribute('aria-selected')==='true');
 if(e.key==='Enter'){
  if(old!==-1||options.length===1)options[Math.max(old,0)].click();
  return
 }
 const index=e.key==='ArrowDown'?(old+1)%options.length:old<=0?options.length-1:old-1;
 if(old>=0)options[old].setAttribute('aria-selected','false');
 options[index].setAttribute('aria-selected','true');e.target.setAttribute('aria-activedescendant',options[index].id);
 options[index].scrollIntoView({block:'nearest'})
}
document.addEventListener('input',e=>{if(e.target.id==='welcomeSearch')showWelcomeMatches()});
document.addEventListener('keydown',searchKeys);
document.addEventListener('focusin',e=>{
 if(e.target.id==='welcomeSearch')showWelcomeMatches();
 else if(!e.target.closest('.welcome-search'))hideWelcomeMatches()
});
document.addEventListener('click',e=>{
 if(!['home','evalHome'].includes(page)||!$('welcomeSearch')?.isConnected)return;
 if(e.target.closest('#welcomeFind')?.id==='welcomeFind'){
  const input=$('welcomeSearch'),active=input.getAttribute('aria-activedescendant');
  if(active&&$(active)){$(active).click();return}
  input.focus();showWelcomeMatches(true);
  if(input.value.trim()&&$('welcomeResults').children.length===1)$('welcomeResults').firstElementChild.click();
  return
 }
 if(e.target.id==='welcomeSearch'){showWelcomeMatches();return}
 hideWelcomeMatches()
});
function dismissSave(){
 clearTimeout(showAutoSave.timer);
 const el=$('saveToast');
 if(!el)return;
 if(el.hidePopover&&el.hasAttribute('popover')){try{el.hidePopover()}catch{}}
 el.hidden=true;el.textContent=''
}
function showAutoSave(title,at,kind){
 // A manual popover stays visible above the editor without moving the cursor.
 let el=$('saveToast');
 if(!el)return;
 dismissSave();
 const ts=new Date(at),clock=[ts.getHours(),ts.getMinutes(),ts.getSeconds()].map(fmt).join(':');
 const heading=kind==='draft'?'已自动保存草稿':'已自动保存';
 el.innerHTML=icon('mark')+'<div><strong>'+heading+'</strong><time>'+clock+'</time><div class="saved-title"></div></div>'+ib('dismissSave','关闭保存提示','x');
 el.querySelector('.saved-title').textContent=String(title);
 el.hidden=false;
 if(el.showPopover){
  el.setAttribute('popover','manual');
  try{el.showPopover()}catch{el.removeAttribute('popover')}
 }
 showAutoSave.timer=setTimeout(dismissSave,5200)
}
