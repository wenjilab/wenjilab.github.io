// Only on the primary host, never in offline exports or on the Pages mirror.
// Each opt-in has its own random deletion token. No application IDs are reused.
const visitStats=(()=>{
 const enabled=online&&location.origin==='https://wenjilab.com';
 const key='wenji-usage-v1',endpoint='/_wenji/admin/metrics/ingest';
 let active='',session='',seq=0,elapsed=0,last=null,route='',timer=0,startOK=false;
 let chain=Promise.resolve(),removing='';
 const safe=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
 const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 function read(){
  try{const x=JSON.parse(localStorage.getItem(key));
   if(x?.consent===true&&safe(x.visitor))return {visitor:x.visitor,share:x.share===true};
   if(safe(x?.erase))return {erase:x.erase}
  }catch{}
  return {}
 }
 function group(){
  if(adminUI.isOpen()||/^\/admin\/?$/.test(location.pathname))return 'admin';
  return page==='home'?'home':isAuthoring()?'cases':'evaluate'
 }
 async function post(body){
  try{
   const res=await fetch(endpoint,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    keepalive:true,headers:{'Content-Type':'application/json','X-Wenji':'admin-v1'},body:JSON.stringify(body),signal:AbortSignal.timeout(9000)});
   return res.ok&&(await res.json()).ok===true
  }catch{return false}
 }
 function send(event,summary){
  if(!active)return;
  const packet={visitor:active,session,event,route,seq:++seq,consent:true};
  if(summary)Object.assign(packet,{summary,share:true});
  else if(event!=='start')packet.seconds=Math.floor(elapsed/1000);
  chain=chain.then(async()=>{
   const choice=read();
   if(choice.visitor!==packet.visitor||session!==packet.session||(summary&&!choice.share))return;
   if(!startOK){
    const started=await post({...packet,event:'start',summary:undefined,share:undefined,seconds:undefined,seq:1});
    if(read().visitor!==packet.visitor||session!==packet.session)return
    startOK=started;
    if(!started&&packet.event==='start')inform('统计服务暂不可用。病历编制和问诊评价可照常使用。');
    if(!started||packet.event==='start')return
   }
   if(!summary||read().share)await post(packet)
  }).catch(()=>{})
 }
 function tick(end=false){
  if(!active)return;
  if(read().visitor!==active){stop();return}
  const now=performance.now();
  if(last!==null)elapsed+=Math.min(25000,Math.max(0,now-last));
  last=end||document.hidden?null:now;
  const next=group();
  if(end)send('end');
  else if(!document.hidden&&next!==route){route=next;send('view')}
 }
 function stop(){
  active=session='';last=null;clearInterval(timer);timer=0;startOK=false
 }
 function refresh(){
  if(!enabled)return;
  const x=read();
  if(x.visitor!==active)stop();
  if(x.visitor&&!active&&!document.hidden){
   try{session=token()}catch{return}
   active=x.visitor;seq=elapsed=0;route=group();last=performance.now();send('start');
   timer=setInterval(()=>{if(!document.hidden){tick();send('beat')}},20000)
  }
  const link=document.getElementById('visitChoice');if(link)link.textContent=label(x)
 }
 function summarize(records){
  // Called once on committing a new text import. Restores and demos never count.
  if(!active)return;
  try{
   const x=read();if(!x.share||active!==x.visitor||wk().demo)return;
   tick();
   for(const record of records){
    if(!record||isSample(record))continue;
    const result=analysis(record),rows=eligible(result.rows),{ok,partial,review,miss}=counts(rows);
    send('interview',{id:token(),turns:result.turns.length,total:rows.length,ok,partial,review,miss})
   }
  }catch{} // A statistics failure must never invalidate a local assessment.
 }
 async function erase(visitor,announce){
  if(removing===visitor)return;
  removing=visitor;
  const done=await post({visitor,event:'forget'});
  removing='';
  if(read().erase!==visitor)return;
  if(done)try{localStorage.setItem(key,'{}')}catch{}
  refresh();
  if(announce)inform(done?'已停止统计并删除本浏览器的访问及问诊计数。':'已停止统计，删除请求待重试。联网后请在统计设置中重试。')
 }
 function dialog(){
  if(!enabled)return;
  const x=read();
  if(x.erase){
   modal('统计已关闭','<p>已停止发送统计。上次未能确认删除，请联网后重试。</p>',btn('close','关闭')+btn('visitOff','重试删除','','primary'));return
  }
  modal('教学使用统计','<p>两项均为自愿选择。关闭统计不影响病历编制和问诊评价。</p>'+
   '<label class="visit-opt"><input id="visitYes" type="checkbox" '+(x.visitor?'checked':'')+'><span><b>分享访问统计</b>记录随机浏览器标识、功能区、访问时间、前台停留时长、登录方式和连接 IP。管理员登录另有安全记录。</span></label>'+
   '<label class="visit-opt"><input id="visitNumbers" type="checkbox" '+(x.share?'checked':'')+(x.visitor?'':' disabled')+'><span><b>另分享新导入问诊的计数</b>仅统计问答轮数及各判读类别的条目数。统计不上传病历、问答、姓名、诊断或文件名。</span></label>'+
   '<p class="visit-note">数据存于问迹首尔主站，IP 保留 7 天，访问与问诊明细保留 30 天。仅经 GitHub 验证的超级管理员可查看完整 IP。关闭访问统计会请求删除本浏览器的统计记录，请在清除浏览器数据前操作。</p>',
   btn('visitOff',x.visitor?'关闭并删除统计':'不参与')+btn('visitSave','保存选择','','primary'));
  $('visitYes').onchange=()=>{const t=$('visitNumbers');t.disabled=!$('visitYes').checked;if(t.disabled)t.checked=false}
 }
 function save(off=false){
  if(!enabled)return;
  const x=read(),accept=!off&&$('visitYes')?.checked;
  if(accept&&x.erase){dialog();return}
  const old=x.visitor||x.erase;
  try{
   const val=accept?{visitor:x.visitor||token(),consent:true,share:$('visitNumbers').checked}:old?{erase:old}:{};
   localStorage.setItem(key,JSON.stringify(val))
  }catch{inform('浏览器无法保存设置，请检查本机存储权限。');return}
  shut();refresh();
  if(!accept&&old)erase(old,true);else inform(accept?'已保存统计选择。':'未参与使用统计。')
 }
 function label(x){return x.erase?'统计已关 · 重试删除':x.visitor?'统计设置 · 已参与':'自愿参与统计'}
 function link(){return enabled?'<button type="button" class="visit-link" id="visitChoice" data-a="visitOptions">'+label(read())+'</button>':''}
 if(enabled){
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(last!==null)tick(true)}else{refresh();tick()}});
  window.addEventListener('pagehide',()=>{if(last!==null)tick(true)});
  window.addEventListener('pageshow',()=>{refresh();tick()});
  window.addEventListener('storage',e=>{if(e.key===key||!e.key)refresh()});
  window.addEventListener('online',()=>{const x=read();if(x.erase)erase(x.erase,true)});
  Promise.resolve().then(()=>{refresh();const x=read();if(x.erase)erase(x.erase,false)})
 }
 return {link,dialog,save,summarize,view(){if(enabled)Promise.resolve().then(()=>tick())}}
})();
