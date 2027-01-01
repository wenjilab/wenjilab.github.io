// Confirmed plans and recoverable editor drafts are separate. No public write API.
glyphs.archive='<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>';
const localArchive=(()=>{
 const database=online?'wenji-workspace':'wenji-offline-workspace';
 const records=new Map(),confirmed=new Map(),drafts=new Map(),storeName='archive';
 const interval=5*60*1000;
 let timer=null,timerId='',deadline=0,editor=null,deleting=false,restoringEditor=false;
 let db,revision='',viewStamp='',extrasStamp='',status='loading',issue='',pending=0,recovery=null;
 let placeholder=wk(),pristine=stateStamp(placeholder),channel;
 const labels={ready:'自动保存已开启',saving:'正在保存',saved:'已存至本机',error:'自动保存暂停'};
 const message=()=>issue||labels[status]||'读取本机记录中';
 const savedCount=()=>records.size+bookmarks.size+localCases.size;
 const date=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 function indicator(){
  return '<div id="localStatus" data-state="'+status+'" class="archive-status">'+
    '<button type="button" class="archive-open" '+act('localData')+' aria-label="本地数据管理，'+esc(message())+'">'+
    icon('archive')+'<span>本地数据<small role="status">'+esc(labels[status])+'</small></span></button>'+versionButton()+'</div>'
 }
 function paint(){
  const el=$('localStatus');
  if(el&&el.dataset.state!==status)el.outerHTML=indicator();
  const alertBox=$('storageWarning');
  if(alertBox){
   alertBox.hidden=!issue;
   alertBox.innerHTML=issue?'<span>'+esc(issue)+'</span>'+btn('localData','查看详情','archive','link'):''
  }
  const line=$('archiveLine');
  if(line)line.textContent=message()
 }
 function stop(text){
  if(status==='error')return;
  cancelTimer();status='error';issue=text;paint()
 }
 const unavailable='当前浏览器无法使用本地存储。请手动导出完整方案，关闭后未导出的内容将丢失。';
 const conflict='其他标签页已修改本地数据。请先导出本页的改动，再刷新读取最新记录。';
 function fail(err){
  stop(err?.name==='QuotaExceededError'?'本机存储空间不足，请立即导出方案，释放空间后重新打开。':'本地保存未完成，请先导出方案。检查浏览器存储权限和剩余空间后再试。')
 }
 // Persist actual results, including per-item judgements and evidence, along with
 // the matching template, input, inclusion flags, review notes and rule versions.
 function scores(w){
  return w.sessions.map(s=>{
   const out=analyze(w.p,s,w.custom),total=eligible(out.rows).length,tally=counts(out.rows);
   return {sid:s.id,total,tally,rate:total&&tally.review!==total?percent(tally.ok,total):'—',
    rows:out.rows.map(r=>({id:r.id,code:r.code,name:w.custom[r.id]?.name||r.name,status:r.status,
     value:r.value,reason:r.reason,evidence:r.evidence,context:r.context})),warnings:out.warnings}
  })
 }
 function extras(){return {stars:[...bookmarks],templates:[...localCases.values()]}}
 function view(){return {id:activeId,sid:wk().sid,page,analysisTab,docTab,lastAuthor}}
 function currentEntry(w){
  return !w.demo&&(w!==placeholder||authorPlan()||stateStamp(w)!==pristine||records.has(activeId))
 }
 function write(changes,removed,extra,where,done,{draft,drop,checkpoint=false}={}){
  // Check and advance the revision in the SAME read/write transaction.
  // Concurrent edits must never silently resurrect a deleted plan.
  // Re-saving an unchanged plan must not invalidate other tabs.
  const expected=revision,changed=!!((changes.length&&!checkpoint)||removed.length||extra||draft||drop);
  const next=changed?newKey():expected;
  const tx=db.transaction(storeName,'readwrite'),table=tx.objectStore(storeName);
  const check=table.get('revision');
  revision=next;pending++;status='saving';paint();
  let stale=false;
  check.onsuccess=()=>{
   if((check.result?.value||'')!==expected){stale=true;tx.abort();return}
   try{
    if(changed)table.put({key:'revision',value:next});
    for(const id of removed){table.delete('plan:'+id);table.delete('draft:'+id)}
    if(drop)table.delete('draft:'+drop);
    if(draft)table.put(draft);
    for(const item of changes)table.put(item);
    if(extra)table.put({key:'extras',value:extra});
    if(where)table.put({key:'view',value:where});
    else if(removed.length)table.delete('view')
   }catch{tx.abort()}
  };
  tx.onabort=()=>{pending--;if(stale)stop(conflict);else fail(tx.error)};
  tx.oncomplete=()=>{
   pending--;
   for(const item of changes){
    const w=spaces.get(item.id);
    confirmed.set(item.id,item.at);
    if(w&&records.get(item.id)?.at===item.at&&records.get(item.id).stamp===stateStamp(w))markSaved(w)
   }
   if(changed){try{channel?.postMessage(next)}catch{/* revision guard still active */}}
   if(status==='error')return;
   status=pending?'saving':savedCount()?'saved':'ready';paint();
   if((draft&&checkpoint)||drop)sidebar();
   done?.()
  }
 }
 function cancelTimer(){
  clearTimeout(timer);timer=null;timerId='';deadline=0
 }
 function editingNow(){
  return !deleting&&status!=='loading'&&status!=='error'&&!wk().demo&&
    (authorPlan()||editor?.id===activeId)
 }
 function tick(){
  const id=timerId;cancelTimer();
  if(id===activeId&&editingNow())capture('timer')
 }
 function syncTimer(){
  if(!editingNow()){cancelTimer();return}
  if(timerId===activeId)return; // Changes and redraws never postpone the checkpoint.
  cancelTimer();timerId=activeId;deadline=Date.now()+interval;timer=setTimeout(tick,interval)
 }
 document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'&&deadline&&Date.now()>=deadline)tick()
 });
 // An open dialog may contain unconfirmed clinical text. Never feed it to the
 // evaluator or export it as part of the accepted plan. Only save explicit fields.
 const settings=['planTitle','planDept','planChief','audience'];
 const fields=['e_exam','e_name','e_ask','e_source','e_mode','e_value','e_minimum','e_when','e_cue','e_row','e_note'];
 function trackEditor(e){
  if(restoringEditor||wk().demo||!$('pop').open)return;
  const key=e.target.id;
  if(!settings.includes(key)&&!fields.includes(key))return;
  const field=fields.includes(key)?$('pop').querySelector('[data-a="saveField"]')?.dataset.v:'';
  if(field===undefined)return;
  if(!editor||editor.id!==activeId||editor.field!==field)editor={id:activeId,field};
  syncTimer();
  // Wait for the source selector's change handler to rebuild the mode selector.
  // Save just the draft row, without touching the plan, timer, scores or exports.
  if(online)queueMicrotask(saveEditorDraft)
 }
 function saveEditorDraft(){
  if(!editor||editor.id!==activeId||!$('pop').open||!editingNow()||!records.has(activeId))return;
  const values=editorValues();
  if(JSON.stringify(values)===JSON.stringify(editor.backup?.values))return;
  const draft={key:'draft:'+activeId,id:activeId,field:editor.field,values,at:Date.now()};
  try{
   write([],[],null,null,null,{draft});
   drafts.set(activeId,draft);editor.backup=draft
  }catch(e){fail(e)}
 }
 function openDraft(){
  if(!editor?.backup||editor.id!==activeId||!$('pop').open)return null;
  return {field:editor.field,at:editor.backup.at}
 }
 document.addEventListener('input',trackEditor);
 document.addEventListener('change',trackEditor);
 $('pop').addEventListener('cancel',()=>finishEditor());
 function editorValues(){
  const values={};
  for(const key of editor.field?fields:settings){
   const el=$(key);if(el)values[key]=key==='e_exam'?el.checked:el.value
  }
  return values
 }
 function finishEditor(){
  if(!editor)return;
  const {id,backup}=editor;editor=null;syncTimer();
  if(!backup||status==='error'||drafts.get(id)!==backup)return;
  drafts.delete(id);
  try{write([],[],null,null,null,{drop:id})}catch(e){fail(e)}
 }
 function resumeDraft(id,fromReload=null){
  const draft=drafts.get(id);
  if(!draft||!spaces.has(id))return;
  if(fromReload){
   if(activeId!==id||fromReload.at!==draft.at||fromReload.field!==draft.field)return
  }else caseChange(id,'form');
  if(draft.field)editField(draft.field);else configure();
  restoringEditor=true;
  try{
   for(const key of draft.field?fields:settings){
    const el=$(key),value=draft.values[key];if(!el)continue;
    if(key==='e_exam'){el.checked=value===true;continue}
    if(typeof value!=='string')continue;
    if(el.tagName==='SELECT'&&![...el.options].some(opt=>opt.value===value))continue;
    el.value=value.slice(0,el.maxLength>0?el.maxLength:2000);
    if(key==='e_source')el.dispatchEvent(new Event('change',{bubbles:true}))
   }
  }finally{restoringEditor=false}
  editor={id,field:draft.field,backup:draft};
  $('pop').querySelector('.modalbody').insertAdjacentHTML('afterbegin',
   note('已恢复 '+esc(date(draft.at))+' 的草稿。保存后修改才会生效，关闭本窗口将丢弃这份草稿。'))
 }
 function capture(kind='change'){
  syncTimer();
  if(status==='loading'||status==='error'||deleting||wk().demo)return;
  try{
   const w=wk(),changes=[],prev=records.get(activeId);
   const timed=kind==='timer',current=currentEntry(w)||timed;
   let draft,checkpoint=false,notify=false;
   if(current){
    const stamp=stateStamp(w);
    if(timed||prev?.stamp!==stamp||prev?.infoConfirmed!==!!w.infoConfirmed){
     checkpoint=timed&&prev?.stamp===stamp;
     const at=Date.now(),results=checkpoint?prev.results:scores(w);
     notify=timed||!!prev||(w===placeholder&&stamp!==pristine);
     if(timed&&editor?.id===activeId&&$('pop').open){
      draft={key:'draft:'+activeId,id:activeId,field:editor.field,values:editorValues(),at};
      drafts.set(activeId,draft);editor.backup=draft
     }
     records.set(activeId,{at,stamp,results,infoConfirmed:!!w.infoConfirmed});
     changes.push({key:'plan:'+activeId,id:activeId,at,plan:copyObj(fullPlan(w)),results})
    }
   }
   const data=extras(),stamp=JSON.stringify(data),where=current&&!['home','evalHome'].includes(page)?view():null;
   const here=JSON.stringify(where),changed=stamp!==extrasStamp;
   if(!changes.length&&!changed&&(!where||viewStamp===here))return;
   extrasStamp=stamp;viewStamp=here;
   const title=draft?.values.planTitle?.trim()||w.p.title;
   write(changes,[],changed?data:null,where,()=>{
    if(kind!=='inline'&&notify&&(!draft||editor?.backup===draft))showAutoSave(title,changes[0].at,draft?'draft':kind)
   },{draft,checkpoint})
  }catch(e){fail(e)}
 }
 // An async model response can land after switching to a different plan.
 // Save only the originating, still-open plan and preserve the current view.
 function captureResult(w){
  if(w===wk())return capture();
  if(status==='loading'||status==='error'||deleting||w.demo)return;
  const id=[...spaces].find(([,v])=>v===w)?.[0];
  if(!id||!records.has(id))return;
  try{
   const stamp=stateStamp(w);
   if(stamp===records.get(id).stamp)return;
   const at=Date.now(),results=scores(w),plan=copyObj(fullPlan(w));
   records.set(id,{at,stamp,results,infoConfirmed:!!w.infoConfirmed});
   write([{key:'plan:'+id,id,at,plan,results}],[],null,null)
  }catch(e){fail(e)}
 }
 function restore(items){
  const restored=new Map(),meta=new Map();
  const data=items.find(i=>i.key==='extras')?.value||{stars:[],templates:[]};
  const visible=new Map();
  for(const d of data.templates){
   validateCase(d);
   const onlineCase=S.templates.get(d.id);
   if(!onlineCase||(onlineCase.kind===d.kind&&compareVersions(d.version,onlineCase.version)>0))visible.set(d.id,d)
  }
  for(const row of items.filter(i=>i.key.startsWith('plan:'))){
   if(!/^[a-z0-9_-]{1,160}$/i.test(row.id)||row.key!=='plan:'+row.id||row.id==='example'||row.plan?.schema!=='nursing-lab/1')throw Error();
   const w=decodePlan(row.plan);
   if(w.demo||!Number.isFinite(row.at)||!Array.isArray(row.results))throw Error();
   restored.set(row.id,w);
   meta.set(row.id,{stamp:stateStamp(w),infoConfirmed:!!w.infoConfirmed,at:row.at,results:row.plan.versions?.rules===RULES_VERSION?row.results:scores(w)})
  }
  if(!Array.isArray(data.stars))throw Error();
  if(visible.size)installDirectory(published,visible);
  for(const id of data.stars)if(S.templates.has(id))bookmarks.add(id);
  extrasStamp=JSON.stringify(extras());revision=items.find(i=>i.key==='revision')?.value||'';
  if(restored.size){
   const old=items.find(i=>i.key==='view')?.value||{};
   spaces=restored;
   for(const [id,item] of meta){records.set(id,item);confirmed.set(id,item.at);markSaved(spaces.get(id))}
   for(const d of items.filter(i=>i.key.startsWith('draft:'))){
    const w=spaces.get(d.id);
    if(w&&d.key==='draft:'+d.id&&d.values&&Number.isFinite(d.at)&&
       (d.field===''||S.bank(w.p).byId.has(d.field)))drafts.set(d.id,d)
   }
   activeId=lastPractice=spaces.has(old.id)?old.id:ordered()[0][0];
   if(old.id===activeId){
    if(included().some(s=>s.id===old.sid))wk().sid=old.sid;
    if(['charts','compare','detail','review','draft','paper'].includes(old.analysisTab))analysisTab=old.analysisTab;
    if(docs.some(([id])=>id===old.docTab))docTab=old.docTab;
   }
   refreshSession();viewStamp=JSON.stringify(view())
  }
 }
 function start(){
  page=lastAuthor='home';
  // A stalled browser storage service must not leave the site permanently
  // behind the opening screen. Fail read-only; ignore late callbacks.
  let watchdog;
  const fallback=(text=unavailable)=>{
   if(status!=='loading')return;
   clearTimeout(watchdog);
   db?.close();
   stop(text);routes.start()
  };
  watchdog=setTimeout(()=>fallback('读取本机存档超时。原存档未改动，自动保存已暂停。请先手动导出新内容，再刷新重试。'),10000);
  try{
   if(!globalThis.indexedDB){fallback();return}
   if(!online)$('app').innerHTML='<div class="empty">正在读取本机病例和问诊记录…</div>';
   const open=indexedDB.open(database,1);
   open.onupgradeneeded=()=>open.result.createObjectStore(storeName,{keyPath:'key'});
   open.onerror=open.onblocked=()=>fallback();
   open.onsuccess=()=>{
    if(status!=='loading'){open.result.close();return}
    db=open.result;
    db.onversionchange=()=>{db.close();stop('本机数据库已更改，请导出未保存的修改后刷新。')};
    db.onclose=()=>stop(unavailable);
    try{
     const read=db.transaction(storeName).objectStore(storeName).getAll();
     read.onerror=()=>fallback();
     read.onsuccess=()=>{
      if(status!=='loading')return;
      clearTimeout(watchdog);
      try{restore(read.result)}
      catch{
       recovery=read.result;
       fallback('存档格式或评分规则不兼容，原数据已保留。请在本地数据中下载原方案备份。');return
      }
      try{
       if(typeof BroadcastChannel==='function'){
        channel=new BroadcastChannel(database);
        channel.onmessage=e=>{if(e.data!==revision)stop(conflict)}
       }
      }catch{/* The transaction guard also works without cross-tab notifications. */}
      status=savedCount()?'saved':'ready';routes.start()
     }
    }catch{fallback()}
   }
  }catch{fallback()}
 }
 function ordered(){
  return [...spaces].filter(([id,w])=>!w.demo&&(records.has(id)||w!==placeholder||stateStamp(w)!==pristine))
   .sort(([a],[b])=>(records.get(b)?.at||0)-(records.get(a)?.at||0))
 }
 function resume(id){
  if(!spaces.has(id))return;
  const w=spaces.get(id);
  caseChange(id,w.sessions.some(r=>r.included)?'results':w.sessions.length?'data':'form')
 }
 function removeSelected(){
  const selected=Array.from($('archiveCards').querySelectorAll('[data-delete-local]:checked'),el=>el.dataset.deleteLocal);
  if(!selected.length)return inform('请先勾选要删除的本地方案。');
  remove(selected)
 }
 function remove(id){
  if(status==='error'||pending)return inform('请确认存储状态后再操作。');
  const all=id===undefined,ids=all?[...records.keys()]:[...new Set(Array.isArray(id)?id:[id])];
  if(!all&&(!ids.length||ids.some(key=>!records.has(key))))return;
  const label=ids.length===1?'「'+spaces.get(ids[0]).p.title+'」':'选中的 '+ids.length+' 个方案';
  if(!confirm(!all?'永久删除'+label+'及其全部草稿、问诊记录和评价？此操作无法撤销。':
    '永久清除本浏览器中的全部问迹方案、问诊原文、评分、收藏和本地模板？此操作无法撤销，不影响共享病例库或已下载的文件。'))return;
  // Do not change the visible workspace until the deletion is committed.
  const keep=ordered().filter(([key])=>!ids.includes(key));
  const next=keep.find(([key])=>key===activeId)||keep[0];
  const where=next?{id:next[0],sid:next[1].sid,page:'home',lastAuthor:'home'}:null;
  deleting=true;cancelTimer();
  try{
   write([],ids,all?{stars:[],templates:[]}:null,where,()=>{
    deleting=false;
    for(const key of ids){records.delete(key);confirmed.delete(key);drafts.delete(key);spaces.delete(key)}
    if(all){
     spaces.clear();bookmarks.clear();installDirectory(published,new Map());
     stagedLibrary=justExported=waitingCatalog=null;pendingFiles=[];draftText='';editing=null;fileSeq++
    }
    if(!next){
     spaces.clear();
     const seed=S.templates.get('copd')||CATALOG.cases[0];
     placeholder=startPlan(seed);pristine=stateStamp(placeholder);
     spaces.set(seed.id,placeholder);markSaved(placeholder);activeId=seed.id
    }else activeId=next[0];
    lastPractice=activeId;page=lastAuthor='home';analysisTab='charts';docTab='patient';
    dataQuery=dataScope=turnQuery=section=formQuery=caseQuery='';scope='exam';pageRows=0;clearFilters();
    status=savedCount()?'saved':'ready';extrasStamp=JSON.stringify(extras());viewStamp=JSON.stringify(view());
    pruneEditingList(ids);
    shut();draw(true);inform(all?'已清除本浏览器中的问迹数据。':'已删除 '+ids.length+' 个本地方案及其记录。')
   })
  }catch(e){fail(e)}
 }
 function cards(filter=''){
  const rows=ordered().filter(([,w])=>[w.p.title,displayChief(w.p),w.p.department,profileName(w.p),...w.sessions.map(s=>s.title)].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  if(!rows.length)return empty(filter?'未找到匹配方案':'尚无个人方案',filter?'换一个关键词试试。':'编辑病例或导入问诊后，可从这里继续。');
  return rows.map(([id,w])=>{
   const item=records.get(id),selected=w.sessions.find(s=>s.included&&s.id===w.sid)||w.sessions.find(s=>s.included);
   const score=item?.results.find(s=>s.sid===selected?.id);
   const check=status==='error'?'':'<label class="archive-check"><input type="checkbox" data-delete-local="'+esc(id)+'" aria-label="选择本地方案 '+esc(w.p.title)+'"></label>';
   return '<article class="archive-card">'+check+'<div><h3>'+esc(w.p.title)+(id===activeId?' <small>当前</small>':'')+'</h3>'+
    '<p>'+esc([profileName(w.p),w.p.department||'自建病例',versionText(w.p)].filter(Boolean).join(' · '))+' · '+w.sessions.length+' 份问诊</p>'+
    (score&&selected?'<p class="archive-score">'+esc(selected.title)+' · 资料充分率 '+esc(score.rate)+'</p>':'')+
    '<time>'+(item&&status!=='error'?'更新于 '+esc(date(item.at)):'请核对保存状态')+'</time></div>'+
    '<div class="row wrap">'+(drafts.has(id)?btn('resumeDraft','恢复草稿','pen','soft',id):'')+
    btn('resumeLocal','继续','arrowRight','soft',id)+btn('exportLocal','导出','download','',id)+
    (status==='error'?'':btn('deleteLocal','删除','','link danger',id))+'</div></article>'
  }).join('')
 }
 function manage(){
  const list=ordered(),total=list.reduce((n,[,w])=>n+w.sessions.length,0);
  modal('本地数据管理','<section class="archive-intro"><h3>'+icon('archive')+'<span id="archiveLine">'+esc(message())+'</span></h3>'+
   '<p>同一浏览器配置的使用者可查看记录。清除网站数据或结束无痕浏览可能丢失记录，请定期导出备份。</p><details><summary>保存与隐私说明</summary><p>编辑中的病历每 5 分钟自动保存，确认修改后立即保存。病例设置和清单条目的未提交内容单独保存为草稿，主动关闭编辑窗口将丢弃草稿。</p>'+
   (online?'<p>刷新原标签页可继续编辑病历或查看评价。分享网址不会附带本机记录。</p>':'')+
   '<p>普通评价保存在本机。管理员单独确认模型判读时，会经主站将本次模拟问答和清单发送至阿里云百炼。清除本地数据不会删除已提交的云端教学草稿。</p>'+
   '</details>'+visitStats.link()+'</section>'+
   '<div class="archive-tools"><b>'+list.length+' 个方案 · '+total+' 份问诊</b>'+search('localSearch','','搜索方案、专科或记录名称')+'</div>'+
   '<div id="archiveCards">'+cards()+'</div>'+
   '<p class="archive-foot">另有 '+localCases.size+' 个本地模板、'+bookmarks.size+' 个收藏。独立示例不计入个人方案。</p>',
   (status!=='error'&&savedCount()?btn('clearLocal','清除全部本地数据','','link danger'):'')+
   (status!=='error'&&list.length?btn('deleteSelectedLocal','删除选中方案','','link danger'):'')+
   (recovery?btn('recoverLocal','下载原存档','download'):'')+
   (status==='error'?btn('reloadLocal','刷新读取','swap'):'')+
   btn('load','打开方案 JSON','folder')+btn('close','完成','check','primary'),'archive-dialog');
  $('localSearch').oninput=e=>{$('archiveCards').innerHTML=cards(e.target.value)}
 }
 function recover(){
  if(recovery)download('问迹_原始存档.json',JSON.stringify(recovery),'application/json')
 }
 function needsWarning(){
  if(editor&&JSON.stringify(editorValues())!==JSON.stringify(editor.backup?.values))return true;
  if(status==='error')return anyUnsaved();
  return pending>0||[...spaces.values()].some(w=>w.demo&&stateStamp(w)!==savedStates.get(w))
 }
 return {start,capture,captureResult,indicator,manage,resume,remove,message,needsWarning,recover,
  canResume:id=>!deleting&&status!=='error'&&confirmed.has(id),openDraft,
  list:ordered,savedAt:id=>confirmed.get(id)||0,hasDraft:id=>drafts.has(id),finishEditor,resumeDraft,removeSelected}
})();
