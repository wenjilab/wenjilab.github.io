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
// Keep navigation and archive recovery independent of the entrance clock.
// Do not navigate or recreate the workspace to finish or replay the animation.
const welcomeIntro=(()=>{
 const root=document.getElementById('intro');
 if(!root?.dataset.intro)return {ready(){},play(){},onHome:()=>false};
 const skip=document.getElementById('introSkip'),retry=document.getElementById('retryCatalog');
 const status=document.getElementById('introStatus'),body=document.body;
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
 const notice=document.getElementById('bootNotice'),duration=5000,fade=420;
 // Decide on the requested URL before a protected route can fall back to home.
 const onHome=()=>location.pathname===siteRoot&&!location.hash;
 let prepared=false,playing=false,endTimer,fadeTimer,slowTimer,returnFocus;
 const behind=['nav','app','storageWarning','lectureStrip','saveToast'].map(id=>document.getElementById(id));
 function loading(text='正在准备工作台…'){
  notice.hidden=false;status.textContent=text
 }
 function finish(){
  playing=false;clearTimeout(endTimer);clearTimeout(fadeTimer);
  document.removeEventListener('visibilitychange',begin);
  root.hidden=skip.hidden=true;root.className='';
  clearTimeout(slowTimer);
  if(!prepared){loading();return}
  notice.hidden=true;
  body.classList.remove('is-opening','is-revealing');
  for(const el of behind)el.inert=false;
  if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});
  returnFocus=null
 }
 function ready(){
  prepared=true;
  if(!playing)finish()
 }
 function play(manual=false){
  if(!onHome()||playing||(!manual&&reduced.matches))return;
  clearTimeout(slowTimer);
  playing=true;notice.hidden=true;
  returnFocus=manual?[...document.querySelectorAll('.version-link')].find(b=>b.getClientRects().length):null;
  body.classList.add('is-opening');
  for(const el of behind)el.inert=true;
  // A background tab must not spend the five seconds before it becomes visible.
  if(document.hidden)document.addEventListener('visibilitychange',begin);
  else begin()
 }
 function begin(){
  if(document.hidden)return;
  document.removeEventListener('visibilitychange',begin);
  if(!onHome()){finish();return}
  root.hidden=skip.hidden=false;root.className='play';
  fadeTimer=setTimeout(()=>{
   if(prepared){body.classList.add('is-revealing');root.classList.add('exit')}
  },duration-fade);
  endTimer=setTimeout(finish,duration)
 }
 function error(){
  prepared=false;finish();
  loading('暂时无法打开病例库，请检查网络后重试。');
  retry.hidden=false;retry.onclick=()=>location.reload()
 }
 skip.onclick=finish;
 document.addEventListener('keydown',e=>{
  if(!playing)return;
  if(e.key==='Escape'){e.preventDefault();finish()}
  if(e.key==='/'||e.key==='Escape')e.stopImmediatePropagation()
 },true);
 reduced.addEventListener?.('change',()=>{if(playing&&reduced.matches)finish()});
 function leaveHome(){if(playing&&!onHome())finish()}
 window.addEventListener('popstate',leaveHome);
 window.addEventListener('hashchange',leaveHome);
 play();
 if(!playing)slowTimer=setTimeout(()=>{if(!prepared)loading()},1200);
 return {ready,play,error,onHome}
})();
function startCatalog(){
 return getPublished('').then(startWorkspace).catch(()=>welcomeIntro.error())
}
