// Only accepted plans enter IndexedDB. The shared catalog has no write API.
glyphs.archive='<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 4 16 4 16 0V5M4 12c0 4 16 4 16 0"/>';
const localArchive=(()=>{
 const database=online?'wenji-workspace':'wenji-offline-workspace';
 const records=new Map(),storeName='archive';
 let db,revision='',viewStamp='',extrasStamp='',status='loading',issue='',pending=0,recovery=null;
 let placeholder=wk(),pristine=stateStamp(placeholder),channel;
 const labels={ready:'自动保存已开启',saving:'正在保存',saved:'已存至本机',error:'自动保存暂停'};
 const message=()=>issue||labels[status]||'读取本机记录中';
 const savedCount=()=>records.size+bookmarks.size+localCases.size;
 const date=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 function indicator(){
  return '<button id="localStatus" data-state="'+status+'" class="archive-status" '+act('localData')+' aria-label="本地数据管理，'+esc(message())+'">'+
    icon('archive')+'<span>本地数据<small role="status">'+esc(labels[status])+'</small></span><b>v'+APP_VERSION+'</b></button>'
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
  status='error';issue=text;paint()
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
   const out=analyze(w.p,s),total=eligible(out.rows).length,tally=counts(out.rows);
   return {sid:s.id,total,tally,rate:total&&tally.review!==total?percent(tally.ok,total):'—',
    rows:out.rows.map(r=>({id:r.id,code:r.code,name:w.custom[r.id]?.name||r.name,status:r.status,
     value:r.value,reason:r.reason,evidence:r.evidence,context:r.context})),warnings:out.warnings}
  })
 }
 function extras(){return {stars:[...bookmarks],templates:[...localCases.values()]}}
 function view(){return {id:activeId,sid:wk().sid,page,analysisTab,docTab,lastAuthor}}
 function currentEntry(w){
  return !w.demo&&(w!==placeholder||page==='form'||page==='docs'||stateStamp(w)!==pristine||records.has(activeId))
 }
 function write(changes,removed,extra,where,done){
  // Check and advance the revision in the SAME read/write transaction.
  // Concurrent edits must never silently resurrect a deleted plan.
  const expected=revision,changed=!!(changes.length||removed.length||extra);
  const next=changed?newKey():expected;
  const tx=db.transaction(storeName,'readwrite'),table=tx.objectStore(storeName);
  const check=table.get('revision');
  revision=next;pending++;status='saving';paint();
  let stale=false;
  check.onsuccess=()=>{
   if((check.result?.value||'')!==expected){stale=true;tx.abort();return}
   try{
    if(changed)table.put({key:'revision',value:next});
    for(const id of removed)table.delete('plan:'+id);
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
    if(w&&records.get(item.id)?.at===item.at&&records.get(item.id).stamp===stateStamp(w))markSaved(w)
   }
   if(changed){try{channel?.postMessage(next)}catch{/* revision guard still active */}}
   if(status==='error')return;
   status=pending?'saving':savedCount()?'saved':'ready';paint();done?.()
  }
 }
 function capture(){
  if(status==='loading'||status==='error'||wk().demo)return;
  try{
   const w=wk(),changes=[],prev=records.get(activeId);
   const current=currentEntry(w);
   if(current){
    const stamp=stateStamp(w);
    if(prev?.stamp!==stamp){
     const at=Date.now(),results=scores(w);
     records.set(activeId,{at,stamp,results});
     changes.push({key:'plan:'+activeId,id:activeId,at,plan:copyObj(fullPlan(w)),results})
    }
   }
   const data=extras(),stamp=JSON.stringify(data),where=current?view():null;
   const here=JSON.stringify(where),changed=stamp!==extrasStamp;
   if(!changes.length&&!changed&&(!where||viewStamp===here))return;
   extrasStamp=stamp;viewStamp=here;
   write(changes,[],changed?data:null,where)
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
   meta.set(row.id,{stamp:stateStamp(w),at:row.at,results:row.results})
  }
  if(!Array.isArray(data.stars))throw Error();
  if(visible.size)installDirectory(published,visible);
  for(const id of data.stars)if(S.templates.has(id))bookmarks.add(id);
  extrasStamp=JSON.stringify(extras());revision=items.find(i=>i.key==='revision')?.value||'';
  if(restored.size){
   const old=items.find(i=>i.key==='view')?.value||{};
   spaces=restored;
   for(const [id,item] of meta){records.set(id,item);markSaved(spaces.get(id))}
   activeId=lastPractice=spaces.has(old.id)?old.id:ordered()[0][0];
   if(old.id===activeId){
    if(included().some(s=>s.id===old.sid))wk().sid=old.sid;
    if(['cases','form','docs','data','results'].includes(old.page))page=old.page;
    if(['charts','compare','detail','review','draft'].includes(old.analysisTab))analysisTab=old.analysisTab;
    if(docs.some(([id])=>id===old.docTab))docTab=old.docTab;
    if(['cases','form','docs'].includes(old.lastAuthor))lastAuthor=old.lastAuthor
   }
   refreshSession();viewStamp=JSON.stringify(view())
  }
 }
 function start(){
  const fallback=(text=unavailable)=>{
   if(status!=='loading')return;
   stop(text);draw()
  };
  try{
   if(!globalThis.indexedDB){fallback();return}
   $('app').innerHTML='<div class="empty">正在读取本机病例和问诊记录…</div>';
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
      status=savedCount()?'saved':'ready';draw()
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
 function remove(id){
  if(status==='error'||pending)return inform('请确认存储状态后再操作。');
  const ids=id?[id]:[...records.keys()];
  if(id&&!records.has(id))return;
  if(!confirm(id?'永久删除「'+spaces.get(id).p.title+'」及其全部问诊记录和评价？此操作无法撤销。':
    '永久清除本浏览器中的全部问迹方案、问诊原文、评分、收藏和本地模板？此操作无法撤销，不影响共享病例库或已下载的文件。'))return;
  // Do not change the visible workspace until the deletion is committed.
  const keep=ordered().filter(([key])=>!ids.includes(key));
  const next=keep.find(([key])=>key===activeId)||keep[0];
  const where=next?{id:next[0],sid:next[1].sid,page:'cases',lastAuthor:'cases'}:null;
  try{
   write([],ids,id?null:{stars:[],templates:[]},where,()=>{
    for(const key of ids){records.delete(key);spaces.delete(key)}
    if(!id){
     spaces.clear();bookmarks.clear();installDirectory(published,new Map());
     stagedLibrary=justExported=waitingCatalog=null;pendingFiles=[];draftText='';editing=null;fileSeq++
    }
    if(!next){
     spaces.clear();
     const seed=S.templates.get('copd')||CATALOG.cases[0];
     placeholder=startPlan(seed);pristine=stateStamp(placeholder);
     spaces.set(seed.id,placeholder);markSaved(placeholder);activeId=seed.id
    }else activeId=next[0];
    lastPractice=activeId;page=lastAuthor='cases';analysisTab='charts';docTab='patient';
    dataQuery=dataScope=turnQuery=section=formQuery=caseQuery='';scope='exam';pageRows=0;clearFilters();
    status=savedCount()?'saved':'ready';extrasStamp=JSON.stringify(extras());viewStamp=JSON.stringify(view());
    shut();draw(true);inform(id?'已删除本地方案及其记录。':'已清除本浏览器中的问迹数据。')
   })
  }catch(e){fail(e)}
 }
 function cards(filter=''){
  const rows=ordered().filter(([,w])=>[w.p.title,w.p.chief,w.p.department,...w.sessions.map(s=>s.title)].join(' ').toLowerCase().includes(filter.trim().toLowerCase()));
  if(!rows.length)return empty(filter?'未找到匹配方案':'尚无个人方案',filter?'换一个关键词试试。':'编辑病例或导入问诊后，可从这里继续。');
  return rows.map(([id,w])=>{
   const item=records.get(id),selected=w.sessions.find(s=>s.included&&s.id===w.sid)||w.sessions.find(s=>s.included);
   const score=item?.results.find(s=>s.sid===selected?.id);
   return '<article class="archive-card"><div><h3>'+esc(w.p.title)+(id===activeId?' <small>当前</small>':'')+'</h3>'+
    '<p>'+esc(w.p.department||'自建病例')+' · '+esc(versionText(w.p))+' · '+w.sessions.length+' 份问诊</p>'+
    (score&&selected?'<p class="archive-score">'+esc(selected.title)+' · 资料充分率 '+esc(score.rate)+'</p>':'')+
    '<time>'+(item&&status!=='error'?'更新于 '+esc(date(item.at)):'请核对保存状态')+'</time></div>'+
    '<div class="row wrap">'+btn('resumeLocal','继续','arrowRight','soft',id)+btn('exportLocal','导出','download','',id)+
    (status==='error'?'':btn('deleteLocal','删除','','link danger',id))+'</div></article>'
  }).join('')
 }
 function manage(){
  const list=ordered(),total=list.reduce((n,[,w])=>n+w.sessions.length,0);
  modal('本地数据管理','<section class="archive-intro"><h3>'+icon('archive')+'<span id="archiveLine">'+esc(message())+'</span></h3>'+
   '<p>病例、问诊原文、评分和复核意见仅在本机处理。确认修改后，请留意保存状态。数据不会上传或跨设备同步。</p>'+
   '<p>共用同一浏览器配置的人可查看记录。清除网站数据或结束无痕浏览可能丢失记录，请定期导出备份。</p></section>'+
   '<div class="archive-tools"><b>'+list.length+' 个方案 · '+total+' 份问诊</b>'+search('localSearch','','搜索方案、专科或记录名称')+'</div>'+
   '<div id="archiveCards">'+cards()+'</div>'+
   '<p class="archive-foot">另有 '+localCases.size+' 个本地模板、'+bookmarks.size+' 个收藏。独立示例不计入个人方案。</p>',
   (status!=='error'&&savedCount()?btn('clearLocal','清除全部本地数据','','link danger'):'')+
   (recovery?btn('recoverLocal','下载原存档','download'):'')+
   (status==='error'?btn('reloadLocal','刷新读取','swap'):'')+
   btn('load','导入方案','upload')+btn('close','完成','check','primary'),'archive-dialog');
  $('localSearch').oninput=e=>{$('archiveCards').innerHTML=cards(e.target.value)}
 }
 function recover(){
  if(recovery)download('问迹_原始存档.json',JSON.stringify(recovery),'application/json')
 }
 function needsWarning(){
  if(status==='error')return anyUnsaved();
  return pending>0||[...spaces.values()].some(w=>w.demo&&stateStamp(w)!==savedStates.get(w))
 }
 return {start,capture,indicator,manage,resume,remove,message,needsWarning,recover}
})();
