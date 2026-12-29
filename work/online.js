// Resolve once, before history changes. Nested URLs always use the same
// public catalog, including when Pages hosts a project under a prefix.
const siteRoot=(()=>{
 const path=location.pathname.replace(/(?:\/index\.html|\/)$/,'');
 const slug=[...pageViews().keys()].sort((a,b)=>b.length-a.length).find(s=>s&&path.endsWith('/'+s));
 return slug?path.slice(0,-slug.length):path+'/'
})();
// The first HTML script runs before the case catalog, intro and workspace.
// No access metrics leave an offline copy, mirror, or preview host.
const siteVisit=(()=>{
 if(location.origin!=='https://wenjilab.com'||typeof fetch!=='function'||!window.crypto?.getRandomValues)return null;
 const key='wenji-usage-v1',endpoint='/_wenji/admin/metrics/ingest';
 const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 const safe=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
 let memory,active=null,group=()=>{
  const path=location.pathname.slice(siteRoot.length);
  return /^admin(?:\/|$)/.test(path)?'admin':/^(?:evaluate|demo)(?:\/|$)/.test(path)?'evaluate':/^(?:cases|build)(?:\/|$)/.test(path)?'cases':'home'
 },changed=()=>{};
 // A stored empty object is an earlier withdrawal. Never override it, a
 // pending erasure or a choice not to share assessment counters.
 function read(){
  try{
   const x=memory||JSON.parse(localStorage.getItem(key));
   if(safe(x?.erase))return {erase:x.erase};
   if(safe(x?.visitor)&&(x.consent===true||x.automatic===true))
    return {visitor:x.visitor,share:x.consent===true&&x.share===true,test:x.test===true,automatic:x.consent!==true}
  }catch{}
  return {}
 }
 function store(x){
  if(memory)memory=x;
  else localStorage.setItem(key,JSON.stringify(x))
 }
 const initial=()=>({automatic:true,visitor:token(),share:false,test:false});
 try{if(localStorage.getItem(key)===null)store(initial())}
 catch{memory=initial()} // Storage unavailable: one page only, no persistent identifier.
 async function post(body){
  try{
   const res=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    keepalive:true,headers:{'Content-Type':'application/json','X-Wenji':'admin-v1'},body:JSON.stringify(body),
    ...(typeof window.AbortSignal?.timeout==='function'?{signal:AbortSignal.timeout(9000)}:{})});
   return res.ok?((await res.json()).ok===true?200:503):res.status||503
  }catch{return 503}
 }
 function packet(a,event,seq){
  return {visitor:a.visitor,session:a.id,event,route:a.route,seq,seconds:Math.floor(a.ms/1000),
    ...(a.automatic?{automatic:true}:{consent:true}),...(event==='start'&&a.test?{test:true}:{})}
 }
 function start(a){
  if(a.ready)return Promise.resolve(200);
  if(!a.pending)a.pending=post({...packet(a,'start',1),seconds:0}).then(code=>{
   a.pending=null;a.ready=code===200;return code
  });
  return a.pending
 }
 function sync(){
  const x=read();
  if(active&&(active.visitor!==x.visitor||active.test!==x.test)){
   clearTimeout(active.early);clearInterval(active.timer);active=null
  }
  if(!active&&x.visitor){
   const a=active={visitor:x.visitor,id:token(),test:x.test,automatic:x.automatic,seq:1,route:group(),ms:0,
     last:document.hidden?null:performance.now()};
   start(a);
   // Capture a short, entirely idle visit even if the tab is later discarded.
   a.early=setTimeout(()=>{if(active===a&&!document.hidden)tick('beat')},2500);
   a.timer=setInterval(()=>{if(active===a&&!document.hidden)tick('beat')},15000)
  }
  changed(x,active?.id||'')
 }
 function tick(event=''){
  const a=active;
  if(!a||event==='end'&&a.last===null)return;
  if(read().visitor!==a.visitor){sync();return}
  const now=performance.now();
  if(a.last!==null)a.ms+=Math.max(0,Math.min(35000,now-a.last));
  a.last=event==='end'||document.hidden?null:now;
  if(event!=='end'&&!document.hidden&&group()!==a.route){a.route=group();event='view'}
  if(!event)return;
  // Do not await other requests when the page disappears. The sequence
  // number makes a late heartbeat or duplicated end harmless on the server.
  if(!a.ready)start(a);
  post(packet(a,event,++a.seq))
 }
 async function interview(id,summary){
  const a=active;
  if(!a||a.id!==id||!read().share)return 409;
  const result=await start(a);
  if(result!==200)return result;
  if(active!==a||!read().share)return 409;
  const code=await post({visitor:a.visitor,session:a.id,event:'interview',route:a.route,consent:true,share:true,seq:++a.seq,summary});
  if(code===409)a.ready=false;
  return code
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden)tick('end');else{sync();tick()}});
 window.addEventListener('pagehide',()=>tick('end'));
 window.addEventListener('pageshow',()=>{sync();tick()});
 window.addEventListener('storage',e=>{if(e.key===key||!e.key)sync()});
 window.addEventListener('online',()=>{if(active&&!document.hidden)tick('beat')});
 sync();
 return {key,token,safe,read,store,post,sync,tick,interview,persistent:!memory,
  attach(route,callback){group=route;changed=callback;sync();tick()}}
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
