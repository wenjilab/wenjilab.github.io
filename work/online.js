// Resolve once, before history changes. Nested URLs always use the same
// public catalog, including when Pages hosts a project under a prefix.
const siteRoot=(()=>{
 const path=location.pathname.replace(/(?:\/index\.html|\/)$/,'');
 const slug=[...pageViews().keys()].sort((a,b)=>b.length-a.length).find(s=>s&&path.endsWith('/'+s));
 return slug?path.slice(0,-slug.length):path+'/'
})();
// Pages reads only the public version marker and an immutable JSON catalog, never any user data.
async function getPublished(previous){
 async function read(path){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  try{
   const r=await fetch(siteRoot+'data/'+path,{cache:'no-store',mode:'same-origin',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal});
   if(!r.ok)throw Error('目录请求失败（'+r.status+'）');
   return await r.json()
  }finally{clearTimeout(timer)}
 }
 const m=await read('index.json');
 if(m?.schema!=='aisp-index/1'||typeof m.revision!=='string'||!/^[0-9a-f]{16}$/.test(m.revision))throw Error('病例目录版本无效，请联系维护者。');
 if(previous===m.revision)return null;
 const batch=await read('catalog.'+m.revision+'.json');
 if(batch?.schema!=='aisp-library/1'||batch.revision!==m.revision||batch.cases?.length!==m.count)throw Error('目录正在更新，请稍后重试。');
 return batch
}
// Start as soon as the introductory markup arrives, ahead of the library and
// workspace scripts. Only a document entry may play automatically.
const welcomeIntro=(()=>{
 const root=document.getElementById('intro');
 if(!root?.dataset.intro)return {ready(){},replay(){},error(){},onHome:()=>false};
 const skip=document.getElementById('introSkip'),retry=document.getElementById('retryCatalog');
 const status=document.getElementById('introStatus'),body=document.body;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const notice=document.getElementById('bootNotice'),wait=document.getElementById('introWait');
 const duration=5000,fade=420;
 const onHome=()=>location.pathname===siteRoot&&!location.hash;
 const behind=['nav','app','storageWarning','lectureStrip','saveToast'].map(id=>document.getElementById(id));
 let prepared=false,playing=false,waiting=false,skipped=false,timer,slowTimer,returnFocus;
 function loading(text='正在准备工作台…'){
  notice.hidden=false;status.textContent=text
 }
 function stop(){
  clearTimeout(timer);clearTimeout(slowTimer);
  document.removeEventListener('visibilitychange',begin);
  playing=waiting=false;
  root.hidden=skip.hidden=wait.hidden=true;root.className='';
  notice.hidden=true;
  body.classList.remove('is-opening','is-revealing');
  for(const el of behind)el.inert=body.classList.contains('wa-open')&&['nav','app','lectureStrip'].includes(el.id);
  if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  returnFocus=null
 }
 // Both the workspace and the intro (or a skip) must be ready. Never remove
 // the foreground for an empty application, even if disk access is delayed.
 function reveal(immediate=false){
  clearTimeout(timer);
  if(!prepared){
   waiting=true;skipped=immediate;
   if(immediate){root.className='hold';skip.hidden=true}
   wait.hidden=false;
   return
  }
  if(immediate||!playing||root.hidden){stop();return}
  wait.hidden=true;
  body.classList.add('is-revealing');
  root.classList.add('exit');
  timer=setTimeout(stop,fade)
 }
 function ready(){
  prepared=true;
  if(!playing)stop();
  else if(waiting)reveal(skipped)
 }
 function play(manual){
  if(!onHome()||playing||(!manual&&reduced.matches))return;
  clearTimeout(slowTimer);
  playing=true;waiting=skipped=false;notice.hidden=true;
  returnFocus=manual?[...document.querySelectorAll('.version-link')].find(b=>b.getClientRects().length):null;
  body.classList.add('is-opening');
  for(const el of behind)el.inert=true;
  if(document.hidden)document.addEventListener('visibilitychange',begin);
  else begin()
 }
 function begin(){
  if(document.hidden)return;
  document.removeEventListener('visibilitychange',begin);
  if(!onHome()){reveal(true);return}
  root.hidden=skip.hidden=false;root.className='play';
  timer=setTimeout(()=>reveal(),duration-fade)
 }
 function error(){
  stop();loading('工作台暂时无法打开，请重新加载。');
  retry.hidden=false;retry.onclick=()=>location.reload()
 }
 skip.onclick=()=>reveal(true);
 document.addEventListener('keydown',e=>{
  if(!playing)return;
  if(e.key==='Escape'){e.preventDefault();reveal(true)}
  if(e.key==='/'||e.key==='Escape')e.stopImmediatePropagation()
 },true);
 reduced.addEventListener?.('change',()=>{if(playing&&reduced.matches)reveal(true)});
 function leaveHome(){if(playing&&!onHome())reveal(true)}
 window.addEventListener('popstate',leaveHome);
 window.addEventListener('hashchange',leaveHome);
 if(window.performance?.getEntriesByType?.('navigation')[0]?.type!=='back_forward')play(false);
 if(!playing)slowTimer=setTimeout(()=>{if(!prepared)loading()},450);
 return {ready,replay:()=>play(true),error,onHome}
})();
async function startCatalog(){
 // Only public teaching cases are bundled. A missing snapshot falls back to
 // the independent public catalog, as in older releases.
 let batch;
 try{
  const raw=document.getElementById('releaseCatalog')?.textContent;
  if(raw)batch=JSON.parse(raw)
 }catch{/* Recover from an incomplete or invalid cached response. */}
 try{
  if(batch?.schema==='aisp-library/1'&&batch.cases?.length)startWorkspace(batch,true);
  else startWorkspace(await getPublished(''),false)
 }catch{welcomeIntro.error()}
}
