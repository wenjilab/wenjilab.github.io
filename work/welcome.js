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
 ['folder','准备病历','选择病例、导入或自建','从病例库选择病例，也可自建或导入脱敏模拟病历。粘贴文本或打开 TXT，使用本机匹配，主站管理员还可确认后发送给模型识别。核对原文中的症状、否认情况和资料来源，再生成独立清单。'],
 ['sliders','配置问诊清单','设置考点与披露规则','勾选考点，按难度设置患者直接讲、追问后讲或具体问才讲的内容。问诊练习时，患者在护生开场后给一句引导。考试时只回答，不提示。'],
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
// Beijing civil time (UTC+08:00), independent of the device's display zone.
// Local solar-term starts in DDhhmm, two per month from 小寒 onwards. Converted
// from NAOJ's UT+9 almanac to UT+8 before bundling (including date rollovers).
// https://eco2.mtk.nao.ac.jp/koyomi/yoko/2027/rekiyou272.html
// https://eco.mtk.nao.ac.jp/cgi-bin/koyomi/cande/phenomena_sy.cgi?year=2028
// 2026 checked against https://www.hko.gov.hk/tc/gts/astronomy/Solar_Term.htm
const homeClock=(()=>{
 const starts={
  2024:'060449 202207 041627 191213 051023 201106 041502 192200 050810 202100 051210 210451 062220 221544 070809 222255 071111 222044 080300 230615 070620 220356 062317 211721',
  2025:'051033 200400 032210 181807 051607 201701 042049 200356 051357 210255 051757 211042 070405 222129 071352 230434 071652 230219 080841 231151 071204 220936 070505 212303',
  2026:'051623 200945 040402 182352 052159 202246 050240 200939 051949 210837 052348 211625 070957 230313 071943 231019 072241 230805 081429 231738 071752 221523 071053 220450',
  2027:'052210 201530 040946 190533 060340 210425 050817 201518 060125 211418 060526 212211 071537 230905 080127 231614 080428 231402 082017 232333 072339 222116 071638 221042',
  2028:'060355 202122 041531 191126 050925 201017 041403 192109 050712 202010 051116 210402 062130 221454 070721 222201 071022 221945 080209 230513 070527 220254 062225 211620',
  2029:'050942 200301 032121 181708 051518 201602 041958 200256 051308 210156 051710 210948 070322 222042 071312 230352 071612 230139 080758 231108 071117 220849 070414 212214',
  2030:'051531 200854 040308 182300 052103 202152 050141 200844 051846 210741 052245 211531 070855 230225 071847 230936 072153 230727 081345 231701 071709 221445 071008 220410',
  2031:'052123 201448 040858 190451 060251 210341 050728 201431 060035 211328 060436 212117 071449 230810 080043 231523 080350 231315 081943 232249 072306 222033 071603 220956',
  2032:'060316 202031 041449 191032 050840 200922 041318 192014 050626 201915 051028 210309 062041 221405 070633 222118 070938 221911 080130 230446 070454 220231 062153 211556',
  2033:'050908 200233 032042 181634 051432 201523 041908 200213 051214 210111 051613 210901 070225 221953 071216 230302 071520 230052 080714 231028 071041 220816 070345 212146',
  2034:'051505 200827 040241 182230 052032 202117 050106 200804 051809 210657 052207 211444 070818 230136 071809 230848 072114 230640 081307 231616 071634 221405 070937 220334',
  2035:'052056 201414 040832 190416 060222 210303 050654 201349 052355 211243 060351 212033 071401 230729 072354 231444 080303 231239 081858 232216 072224 222003 071526 220931',
  2036:'060244 202011 041420 191014 050812 200903 041246 191950 050549 201845 050947 210232 061958 221323 070549 222032 070855 221823 080049 230359 070415 220145 062116 211513',
 };
 for(const year in starts) starts[year]=starts[year].split(' ');
 const terms='小寒 大寒 立春 雨水 惊蛰 春分 清明 谷雨 立夏 小满 芒种 夏至 小暑 大暑 立秋 处暑 白露 秋分 寒露 霜降 立冬 小雪 大雪 冬至'.split(' ');
 function read(ms){
  const bj=new Date(ms+8*3600000),year=bj.getUTCFullYear(),month=bj.getUTCMonth();
  const iso=bj.toISOString(),day=iso.slice(8,10),clock=iso.slice(11,19);
  const dates=starts[year],i=month*2;
  const at=day+clock.slice(0,2)+clock.slice(3,5);
  // January before 小寒 is still the preceding year's 冬至.
  const term=dates?terms[(i+(at>=dates[i+1]?1:at>=dates[i]?0:-1)+24)%24]:'';
  return {date:year+'年'+(month+1)+'月'+Number(day)+'日　星期'+'日一二三四五六'[bj.getUTCDay()],clock,term,iso:iso.slice(0,19)+'+08:00'}
 }
 let timer;
 function schedule(now){
  clearTimeout(timer);
  if(!document.hidden)timer=setTimeout(tick,1000-now%1000)
 }
 function tick(){
  clearTimeout(timer);
  const root=$('homeClock');
  if(document.hidden||!root?.isConnected)return;
  const now=Date.now(),v=read(now);
  const time=root.querySelector('time'),date=root.querySelector('.beijing-date'),term=root.querySelector('.beijing-term');
  time.dateTime=v.iso;time.textContent=v.clock;
  if(date.textContent!==v.date)date.textContent=v.date;
  if(term.textContent!==v.term){term.textContent=v.term;term.parentElement.hidden=!v.term}
  schedule(now)
 }
 function view(){
  const now=Date.now(),v=read(now);
  schedule(now);
  return `<div id="homeClock" aria-live="off">
   <span class="beijing-date">${v.date}</span>
   <span>${icon('clock')}北京时间 <time datetime="${v.iso}">${v.clock}</time></span>
   <span class="beijing-season"${v.term?'':' hidden'}>节气 <b class="beijing-term">${v.term}</b></span>
  </div>`
 }
 document.addEventListener('visibilitychange',tick);
 window.addEventListener('pageshow',tick);
 return {read,view}
})();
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
 <div class="welcome-info">${icon('shield')}<span>${info}</span>${management}${visitStats.link()}
 </div>
 ${rating?'':homeClock.view()}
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
  items.push(['setup',d.id,d.dx,N.surgery.sectionName(d),'folder',N.rank(d,query)])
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
