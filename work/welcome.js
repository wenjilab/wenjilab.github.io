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
  const sub=localArchive.hasDraft(id)?'有待确认的草稿':w.p.chief||w.p.department||'自建病历';
  return '<div class="editing-row'+(selected?' is-current':'')+'">'+
    '<input type="checkbox" data-editing="'+esc(id)+'" aria-label="选择病历 '+esc(title)+'" '+(editingChecks.has(id)?'checked':'')+'>'+
    '<button '+act('resumeEditing',id)+' title="'+esc(title+' · '+sub)+'" '+(selected?'aria-current="true"':'')+'>'+
    '<b>'+esc(title)+'</b><small>'+esc(sub)+'</small></button></div>'
 }).join('');
 return `<section class="editing-panel${editingExpanded?' expanded':''}" id="editingPane" aria-label="本次编辑的病历">
 <div class="editing-head"><div>本次编辑 <span>${n}</span></div>
 <button id="editingToggle" ${act('toggleEditing')} aria-expanded="${editingExpanded}" aria-controls="editingContents">本次编辑 · ${n} ${icon('down')}</button>
 ${n?'<button id="editingSelect" '+act('selectEditing')+'>'+(chosen===n?'取消全选':'全选')+'</button>':''}</div>
 <div id="editingContents"><div class="editing-list">${rows||'<div class="editing-empty">'+icon('pages')+'<span>本次编辑的病历会显示在这里</span></div>'}</div>
 <button class="editing-clear" title="只移除列表条目，保留本地存档" ${act('clearEditing')} ${n?'':'disabled'}>${icon('clearList')}<span id="editingClearText">${chosen?'清除所选（'+chosen+'）':'清空列表'}</span></button></div>
 </section>`
}
glyphs.clearList='<path d="M3 5h17M3 11h10M3 17h8m5-2 5 5m0-5-5 5"/>';
glyphs.launch='<path d="M5 19 19 5M6 5h13v13"/>';
glyphs.shield='<path d="m12 3 8 3v5c0 5-4 8-8 10-4-2-8-5-8-10V6z"/><path d="m8.7 11.7 2.4 2.4 4.6-4.7"/>';
const welcomeArt=/*WELCOME_ART*/;
const welcomeSteps=[
 ['folder','准备模拟病例','选择专科与主诉，或从空白病历开始。','打开病例库，选中病例并确认主诉。选择“自建病例”可以从空白清单开始。请只使用脱敏的模拟教学资料。'],
 ['sliders','配置问诊清单','选择考点，设置患者能说什么、何时说。','在清单中勾选考点，点击条目编辑病例事实、信息来源和披露时机。确认最低信息要求，再保存条目。'],
 ['pages','生成患者提示词','复制提示词到 AISP，开展模拟问诊。','在“病历与提示词”中核对患者提示词，复制到 AISP 问诊平台。问诊结束后，回到“问诊评价”导入对话文本，即可回看问答证据、图表和逐项评价。']
];
function welcomeGuide(index){
 const [,title,,body]=welcomeSteps[index],hasWork=!!recentEditing();
 modal('第 '+(index+1)+' 步 · '+title,'<p>'+esc(body)+'</p>',
  btn('close','返回')+(index&&hasWork?index===1?btn('continueRecent','继续编辑','pen','primary'):btn('phase','查看提示词','pages','primary','docs'):btn('nav','选择病例','folder','primary','cases')))
}
function welcomePage(){
 const recent=recentEditing(),draft=recent&&localArchive.hasDraft(recent);
 return `<section class="welcome">
 <header class="top"><div class="heading"><h1>病历编制</h1></div>
 <div class="row controls">${btn('catalogTools','病例库管理','grid')+btn('load','导入方案','upload')+ib('full','切换全屏','expand')}</div></header>
 <section class="welcome-hero">
 <div class="welcome-art" aria-hidden="true">${welcomeArt}</div>
 <div class="welcome-copy"><div class="welcome-kicker">${icon('activity')} 护理问诊教学工作台</div>
 <h2>欢迎使用<span>问迹</span></h2>
 <p>为模拟患者编制病历，设定问诊考点与信息披露规则，生成可直接用于 AISP 的患者提示词。</p>
 <div class="welcome-actions">${btn('nav','从病例库开始','folder','primary','cases')+btn('create','自建病历','plus')}
 ${recent?btn('continueRecent',draft?'恢复上次草稿':'继续上次编辑','clock','link'):''}</div></div>
 </section>
 <section class="welcome-steps"><div class="between"><h2>编制指南</h2>${btn('demo','查看问诊评价示例','chart','link')}</div>
 <div class="welcome-grid">${welcomeSteps.map(([ic,title,detail],i)=>`<button class="welcome-step" ${act('guide',i)}>
 <span class="welcome-step-icon">${icon(ic)}</span><span class="welcome-no">${fmt(i+1)}</span>
 <strong>${title}${icon('chevron')}</strong><span class="welcome-desc">${detail}</span></button>`).join('')}</div>
 </section>
 <div class="welcome-info">${icon('shield')}<span>编辑中的病历每 5 分钟自动保存到本机。共用电脑时，请在使用后清除个人数据。</span>
 ${btn('localData','管理本地数据','arrowRight','link')}</div>
 </section>`
}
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
