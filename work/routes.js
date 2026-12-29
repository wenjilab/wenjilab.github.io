// Public URLs identify steps only. An open document uses history for Back
// and Forward. A reload needs a separate one-use pointer in this tab.
const routes=(()=>{
 const active=online&&typeof window.history?.pushState==='function';
 const views=pageViews();
 const keys=new WeakMap();
 function key(plan){
  if(!keys.has(plan))keys.set(plan,newKey());
  return keys.get(plan)
 }
 function address(){
  // Old course links used /#/cases and /#/demo/detail.
  if(location.hash)return location.hash.replace(/^#\/?/,'').replace(/\/$/,'');
  return location.pathname.slice(siteRoot.length).replace(/(?:^|\/)index\.html$|\/$/,'')
 }
 function current(){
  for(const [slug,v] of views){
   if(page!==v.page||v.doc&&v.doc!==docTab||v.tab&&v.tab!==analysisTab)continue;
   if(v.demo!==undefined&&v.demo!==!!wk().demo)continue;
   return slug
  }
  return ''
 }
 // Pages redirects /step to /step/ on a network reload, losing history.state.
 // Write only as the document leaves. A link opened with window.open can copy
 // sessionStorage, so never use the presence of a pointer as proof of reload.
 const resumeKey='wenji-reload-1';
 function reloading(){
  try{return window.performance.getEntriesByType('navigation')[0]?.type==='reload'}
  catch{return false}
 }
 function leave(){
  try{
   sessionStorage.removeItem(resumeKey);
   const slug=current(),v=views.get(slug),marker=window.history.state?.view;
   if(!v?.local||wk().demo||!localArchive.canResume(activeId)||
      marker!==key(wk())||address()!==slug||location.hash||location.search)return;
   // No names, free text, scores, record content or draft values in this pointer.
   const item={slug,marker,id:activeId,plan:p().id,sid:wk().sid,draft:localArchive.openDraft()};
   if(page==='form')Object.assign(item,{scope,section,rows:formQuery?0:pageRows});
   if(page==='results'){
    if(analysisTab==='detail')Object.assign(item,{group:detailGroup,filter:detailFilter});
    if(analysisTab==='charts')Object.assign(item,{topic:chartTopic,turn:displayedTurn,offset:graphOffset})
   }
   sessionStorage.setItem(resumeKey,JSON.stringify(item))
  }catch{/* Storage unavailable: a safe welcome page on the next visit. */}
 }
 function takeReload(){
  try{
   const raw=sessionStorage.getItem(resumeKey);
   sessionStorage.removeItem(resumeKey);
   if(!raw||!reloading()||location.hash||location.search)return;
   const item=JSON.parse(raw),v=views.get(item.slug),w=spaces.get(item.id);
   if(!v?.local||item.slug!==address()||!w||w.demo||w.p.id!==item.plan||
      !localArchive.canResume(item.id)||typeof item.marker!=='string'||!item.marker)return;
   if(window.history.state?.view&&window.history.state.view!==item.marker)return;
   // A removed or excluded session must never silently open a different result.
   if((v.page==='results'||item.sid)&&!w.sessions.some(s=>s.included&&s.id===item.sid))return;
   return item
  }catch{/* A broken or missing pointer never grants a private view. */}
 }
 function resume(item,v){
  activeId=lastPractice=item.id;
  const w=wk();
  keys.set(w,item.marker);
  w.sid=item.sid;
  clearFilters();
  if(v.page==='form'){
   if(['all','active','exam','rec','missing'].includes(item.scope))scope=item.scope;
   if(Object.hasOwn(CATALOG.groups,item.section))section=item.section;
   if(Number.isSafeInteger(item.rows)&&item.rows>0)pageRows=item.rows
  }
  if(v.doc)docTab=v.doc;
  if(v.tab)analysisTab=v.tab;
  if(v.tab==='detail'){
   if(Object.hasOwn(states,item.filter))detailFilter=item.filter;
   if(item.group&&analysis().rows.some(r=>r.group===item.group))detailGroup=item.group
  }
  if(v.tab==='charts'){
   if(typeof item.topic==='string')chartTopic=item.topic;
   if(Number.isSafeInteger(item.turn)&&item.turn>0)displayedTurn=item.turn;
   if(Number.isSafeInteger(item.offset)&&item.offset>0)graphOffset=item.offset
  }
  page=v.page;
  if(isAuthoring())lastAuthor=page;
  draw();
  if(item.draft)localArchive.resumeDraft(item.id,item.draft)
 }
 let moving=false,started=false;
 function sync(replace=false){
  if(moving||!started||adminUI.isOpen())return;
  const slug=current(),v=views.get(slug);
  document.title=(v.demo?'教学示例 · ':'')+v.title+' · 问迹 WENJI';
  if(!active)return;
  const path=siteRoot+slug,same=location.pathname===path&&!location.hash&&!(v.local&&location.search);
  const marker=v.local?key(wk()):null;
  if(same&&window.history.state?.view===marker)return;
  // No plan IDs, search terms, scores, names or interview text in history.
  try{window.history[replace||same?'replaceState':'pushState']({view:marker},'',path+(v.local?'':location.search))}
  catch{/* The workspace still works if browser history changes are restricted. */}
 }
 function visit(initial=false,item=null){
  if(!started)return;
  if(!active){draw();return}
  const slug=address(),v=views.get(slug);
  if(!initial&&!adminUI.isOpen()&&slug===current()){sync(true);return}
  if($('pop').open){sync(true);inform('请先完成或关闭当前窗口，再切换页面。');return}
  if(v?.page==='admin'){moving=true;try{draw();adminUI.open()}finally{moving=false}return}
  if(!adminUI.leave()){history.pushState({},'',siteRoot+'admin');return}
  const plan=wk().demo?spaces.get(lastPractice):wk();
  const needsPlan=v?.local&&(initial||!plan||window.history.state?.view!==key(plan));
  moving=true;
  try{
   if(item){resume(item,v)}
   else if(!v||needsPlan){
    changeArea(slug.startsWith('evaluate/')?'evaluate':'build');
    if(needsPlan)inform(slug.startsWith('evaluate/')?'请先选择本机问诊记录或导入文本。':'请先选择病例或打开本机病历。')
   }else if(v.demo){
    if(!wk().demo)showDemo();
    if(v.page!==page||v.tab&&analysisTab!==v.tab)phase(v.tab||v.page)
   }else if(v.page==='home'||v.page==='evalHome'){
    changeArea(v.page==='home'?'build':'evaluate')
   }else{
    if(wk().demo)changeArea('build');
    if(v.doc){docTab=v.doc;goto('docs')}
    else phase(v.tab||v.page)
   }
  }finally{moving=false;sync(true)}
 }
 function start(){
  started=true;
  if(!active){draw();if(online)welcomeIntro.ready();return}
  const item=takeReload();
  // A new tab may inherit copies of both sidebar lists from its opener.
  // Discard only those shortcuts. Never delete any archived work.
  if(!item&&!reloading()&&(window.opener||views.get(address())?.local)){
   editingIds=[];ratingIds=[];storeEditing();storeRatings()
  }
  window.addEventListener('pagehide',leave);
  window.addEventListener('popstate',()=>visit());
  window.addEventListener('hashchange',()=>visit());
  visit(true,item);memberUI.start();
  welcomeIntro.ready()
 }
 return {start,sync}
})();
