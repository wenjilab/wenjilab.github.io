// Both work areas share the frame, but selections and clear actions are independent.
function recentPanel(area,expanded,n,chosen,rows){
 const author=area==='Editing',title=author?'本次编辑':'本次评价',item=author?'病历':'问诊记录';
 return `<section class="editing-panel${expanded?' expanded':''}" id="editingPane" aria-label="${title}的${item}">
 <div class="editing-head"><div>${title} <span>${n}</span></div>
 <button id="editingToggle" ${act('toggle'+area)} aria-expanded="${expanded}" aria-controls="editingContents">${title} · ${n} ${icon('down')}</button>
 ${n?'<button id="editingSelect" '+act('select'+area)+'>'+(chosen===n?'取消全选':'全选')+'</button>':''}</div>
 <div id="editingContents"><div class="editing-list">${rows||'<div class="editing-empty">'+lessonArt(!author,0)+'<span>'+(author?'编辑过的病历会显示在这里':'评价过的问诊会显示在这里')+'</span></div>'}</div>
 <button class="editing-clear" title="只移除列表条目，保留本地存档" ${act('clear'+area)} ${n?'':'disabled'}>${icon('clearList')}<span id="editingClearText">${chosen?'清除所选（'+chosen+'）':'清空列表'}</span></button></div>
 </section>`
}

// Different copies of a plan can share a session ID. Use the workspace ID
// (not a title or a template ID) to always reopen the correct assessment.
// Workspace IDs are restricted to letters, digits, underscores and hyphens.
// Keep everything after the first delimiter as the original session ID.
const ratingKey=(id,sid)=>id+'|'+sid;
const ratingPlanId=key=>key.slice(0,key.indexOf('|'));
const ratingsStorage=(online?'wenji':'wenji-offline')+'-ratings-1';
const ratingChecks=new Set(),ratingEntries=new Map();
let ratingIds=[],ratingsExpanded=false;
try{
 const saved=JSON.parse(sessionStorage.getItem(ratingsStorage));
 if(Array.isArray(saved))ratingIds=[...new Set(saved.filter(id=>typeof id==='string'))]
}catch{/* The in-memory list also works when storage is unavailable. */}
function storeRatings(){
 try{
  // Neither demo keys nor titles, scores or transcripts belong in session storage.
  const personal=ratingIds.filter(key=>spaces.get(ratingPlanId(key))?.demo===false);
  if(personal.length)sessionStorage.setItem(ratingsStorage,JSON.stringify(personal));
  else sessionStorage.removeItem(ratingsStorage)
 }catch{}
}
function rememberRatings(id,sessions){
 const fresh=new Set(sessions.filter(s=>s.included).map(s=>ratingKey(id,s.id)).reverse());
 if(!fresh.size||(fresh.size===1&&fresh.has(ratingIds[0])))return;
 ratingIds=[...fresh,...ratingIds.filter(key=>!fresh.has(key))];
 storeRatings()
}
function syncRatings(){
 // Opening the welcome page or the import form alone must never populate the list.
 if(page==='results'&&cur())rememberRatings(activeId,[cur()]);
 ratingEntries.clear();
 if(!ratingIds.length)return;
 const wanted=new Set(ratingIds);
 for(const [id,w] of spaces){
  for(const s of w.sessions){
   const key=ratingKey(id,s.id);
   if(s.included&&wanted.has(key))ratingEntries.set(key,{w,s})
  }
 }
 if(ratingEntries.size!==ratingIds.length){
  ratingIds=ratingIds.filter(key=>ratingEntries.has(key));
  for(const key of ratingChecks)if(!ratingEntries.has(key))ratingChecks.delete(key);
  storeRatings()
 }
}
function recentRating(){
 const recent=ratingIds.find(key=>ratingEntries.get(key)?.w.demo===false);
 if(recent)return recent;
 for(const [id,w] of localArchive.list()){
  const s=w.sessions.find(r=>r.included&&r.id===w.sid)||w.sessions.find(r=>r.included);
  if(s)return ratingKey(id,s.id)
 }
 return ''
}
function resumeRating(key){
 const id=ratingPlanId(key),sid=key.slice(id.length+1),w=spaces.get(id);
 if(!w?.sessions.some(s=>s.id===sid&&s.included))return inform('该问诊记录已移除或未纳入评价。');
 ratingsExpanded=false;
 w.sid=sid;
 // caseChange clears previous filters and always opens the charts tab.
 caseChange(id,'results')
}
function toggleRatings(){
 ratingsExpanded=!ratingsExpanded;
 $('editingToggle').setAttribute('aria-expanded',String(ratingsExpanded));
 $('editingPane').classList.toggle('expanded',ratingsExpanded)
}
function selectRatings(key,checked){
 if(key){
  if(checked)ratingChecks.add(key);else ratingChecks.delete(key)
 }else{
  const all=ratingChecks.size===ratingIds.length;
  ratingChecks.clear();
  if(!all)for(const id of ratingIds)ratingChecks.add(id);
  for(const box of document.querySelectorAll('input[data-rating]'))box.checked=ratingChecks.has(box.dataset.rating)
 }
 $('editingSelect').textContent=ratingChecks.size===ratingIds.length?'取消全选':'全选';
 $('editingClearText').textContent=ratingChecks.size?'清除所选（'+ratingChecks.size+'）':'清空列表'
}
function clearRatings(){
 const drop=new Set(ratingChecks.size?ratingChecks:ratingIds);
 if(!drop.size||!confirm('从本次评价列表移除 '+drop.size+' 份问诊记录？仅清理列表，不会删除本地病历、问诊原文或评分。'))return;
 ratingIds=ratingIds.filter(key=>!drop.has(key));
 ratingChecks.clear();
 storeRatings();
 if(page!=='evalHome'&&drop.has(ratingKey(activeId,wk().sid)))changeArea('evaluate');
 else draw();
 inform('已移除 '+drop.size+' 份问诊记录，本地存档保留。')
}
function ratingsSidebar(){
 // Number same-name records in workspace order, independent of the active row.
 const names=new Map();
 for(const entry of ratingEntries.values()){
  const name=entry.s.title||'未命名问诊';
  entry.ordinal=(names.get(name)||0)+1;
  names.set(name,entry.ordinal)
 }
 const rows=ratingIds.map(key=>{
  const {w,s,ordinal}=ratingEntries.get(key);
  const selected=page!=='evalHome'&&key===ratingKey(activeId,wk().sid);
  const title=s.title||'未命名问诊';
  const sub=(names.get(title)>1?fmt(ordinal)+' · ':'')+(w.demo?'示例 · '+s.id+' · ':'')+w.p.title;
  const label=esc(title+' · '+sub);
  return '<div class="editing-row'+(selected?' is-current':'')+'">'+
    '<input type="checkbox" data-rating="'+esc(key)+'" aria-label="选择问诊记录 '+label+'" '+(ratingChecks.has(key)?'checked':'')+'>'+
    '<button '+act('resumeRating',key)+' title="'+label+'" '+(selected?'aria-current="true"':'')+'>'+
    '<b>'+esc(title)+'</b><small>'+esc(sub)+'</small></button></div>'
 }).join('');
 return recentPanel('Ratings',ratingsExpanded,ratingIds.length,ratingChecks.size,rows)
}
