// Only on the primary host, never in offline exports or on the Pages mirror.
// Each opt-in has its own random deletion token. No application IDs are reused.
const visitStats=(()=>{
 const enabled=online&&location.origin==='https://wenjilab.com';
 const key='wenji-usage-v1',endpoint='/_wenji/admin/metrics/ingest';
 let active='',session='',seq=0,elapsed=0,last=null,route='',timer=0,startOK=false;
 let chain=Promise.resolve(),removing='',retryTimer=0,retryCount=0,paused=false,activeTest=false;
 const outbox=new Map(),prefix=key+':assessment:',ttl=30*86400000;
 const localId=id=>typeof id==='string'&&/^u[A-Za-z0-9-]{1,90}$/.test(id);
 const safe=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
 const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 function read(){
  try{const x=JSON.parse(localStorage.getItem(key));
   if(x?.consent===true&&safe(x.visitor))return {visitor:x.visitor,share:x.share===true,test:x.test===true};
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
   return res.ok?((await res.json()).ok===true?200:503):res.status||503
  }catch{return 503}
 }
 function notice(){
  const n=outbox.size;
  let el=document.getElementById('visitQueue');
  if(!n){if(el)el.hidden=true;return}
  if(!el){
   el=document.createElement('button');el.id='visitQueue';el.type='button';el.dataset.a='visitOptions';
   el.setAttribute('aria-live','polite');document.body.appendChild(el)
  }
  el.hidden=false;el.textContent=(paused?'统计待重试 ':'统计同步中 ')+n+' 份 · 查看'
 }
 function resetQueue(erase=false){
  clearTimeout(retryTimer);retryTimer=retryCount=0;outbox.clear();paused=false;notice();
  if(erase)try{for(let i=localStorage.length-1;i>=0;i--){
   const k=localStorage.key(i);if(k?.startsWith(prefix))localStorage.removeItem(k)
  }}catch{}
 }
 function postpone(code){
  if(paused||!outbox.size)return;
  paused=true;notice();
  const retryable=code===429||code===409||code>=500;
  if(retryable&&retryCount<6){
   const delay=code===429?62000:Math.min(64000,2000*2**retryCount);
   retryCount++;retryTimer=setTimeout(()=>resume(false),delay)
  }
  if(!retryable||retryCount===1)inform('本机问诊已保留，统计尚未同步。可在统计设置中重试。')
 }
 // Persist only bounded counters and random identifiers. Never transmit a local
 // record id, title, evidence, template or arbitrary replayed storage fields.
 function valid(x){
  const nums=[x?.turns,x?.total,x?.ok,x?.partial,x?.review,x?.miss];
  return safe(x?.id)&&nums.every(n=>Number.isInteger(n)&&n>=0&&n<=10000)&&
   x.turns>0&&x.total<=2000&&nums.slice(2).reduce((a,b)=>a+b,0)===x.total&&
   Array.isArray(x.general)&&x.general.length===5&&x.general.every((n,i)=>Number.isInteger(n)&&n>=0&&n<=nums[i+1])&&
   x.general.slice(1).reduce((a,b)=>a+b,0)===x.general[0]&&
   Number.isInteger(x.unknown)&&x.unknown>=0&&x.unknown<=x.total&&
   Number.isInteger(x.absent)&&x.absent>=0&&x.absent<=x.review&&
   Number.isInteger(x.revision)&&x.revision>=1&&x.revision<=2147483647&&typeof x.test==='boolean'&&
   ['local','hybrid','manual'].includes(x.stage)
 }
 const pack=({id,turns,total,ok,partial,review,miss,general,absent,unknown,test,revision,stage})=>
   ({id,turns,total,ok,partial,review,miss,general,absent,unknown,test,revision,stage});
 function saved(id){
  try{
   if(!localId(id))return;
   const x=JSON.parse(localStorage.getItem(prefix+id));
   if(!x)return;
   if(x.owner!==active||!Number.isSafeInteger(x.at)||Math.abs(Date.now()-x.at)>=ttl||!valid(x.last)||
      !Number.isInteger(x.ack)||x.ack<0||x.ack>x.last.revision||
      (!x.ack&&(!valid(x.first)||x.first.id!==x.last.id||x.first.revision!==1))){
     localStorage.removeItem(prefix+id);return
   }
   return x
  }catch{}
 }
 function persist(id,x){
  try{localStorage.setItem(prefix+id,JSON.stringify(x))}
  catch{inform('统计同步暂存失败，请保持当前页打开。问诊结果仍在本机。')}
 }
 async function startSession(packet){
  if(startOK)return 200;
  const {visitor,session:id,route}=packet;
  const code=await post({visitor,session:id,event:'start',route,consent:true,seq:1,...(activeTest?{test:true}:{})});
  if(read().visitor===visitor&&session===id)startOK=code===200;
  return code
 }
 function send(event){
  if(!active)return;
  const packet={visitor:active,session,event,route,seq:++seq,consent:true};
  if(event!=='start')packet.seconds=Math.floor(elapsed/1000);
  chain=chain.then(async()=>{
   if(read().visitor!==packet.visitor||session!==packet.session)return;
   if(await startSession(packet)!==200){
    if(event==='start')inform('统计服务暂不可用。病历编制和问诊评价可照常使用。');
    return
   }
   if(event!=='start'&&read().visitor===packet.visitor&&session===packet.session)await post(packet)
  }).catch(()=>{})
 }
 function flush(id){
  const current=active,tab=session;
  const allowed=()=>{const x=read();return tab===session&&current===x.visitor&&x.share&&!paused};
  chain=chain.then(async()=>{
   while(allowed()&&outbox.has(id)){
    const x=outbox.get(id);
    if(x.owner!==current||Date.now()-x.at>=ttl){outbox.delete(id);notice();return}
    const summary=pack(x.ack?x.last:x.first),packet={visitor:current,session:tab,event:'interview',route,consent:true,seq:++seq,share:true,summary};
    let code=await startSession(packet);
    if(!allowed())return;
    if(code===200)code=await post(packet);
    if(!allowed()||outbox.get(id)!==x)return;
    if(code!==200){
     if(code===409)startOK=false;
     postpone(code);return
    }
    retryCount=0;x.ack=summary.revision;delete x.first;
    const pending=saved(id);
    if(pending?.last.id===x.last.id&&pending.last.revision>x.last.revision){
     x.last=pending.last;x.ack=Math.max(pending.ack,x.ack)
    }
    if(x.ack===x.last.revision)outbox.delete(id);
    persist(id,x);notice()
   }
  }).catch(()=>postpone(503))
 }
 function resume(force=true){
  if(!enabled||!active||!read().share)return;
  clearTimeout(retryTimer);retryTimer=0;paused=false;
  if(force)retryCount=0;
  try{
   for(let i=localStorage.length-1;i>=0;i--){
    const k=localStorage.key(i);if(!k?.startsWith(prefix))continue;
    const id=k.slice(prefix.length),x=saved(id);
    if(x&&x.last.revision>x.ack&&!outbox.has(id))outbox.set(id,x)
   }
  }catch{}
  notice();for(const id of outbox.keys())flush(id)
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
  resetQueue();active=session='';last=null;clearInterval(timer);timer=0;startOK=false
 }
 function refresh(){
  if(!enabled)return;
  const x=read();
  if(x.visitor!==active||x.test!==activeTest)stop();
  if(!x.share&&outbox.size)resetQueue();
  if(x.visitor&&!active&&!document.hidden){
   try{session=token()}catch{return}
   active=x.visitor;activeTest=x.test;seq=elapsed=0;route=group();last=performance.now();send('start');resume();
   timer=setInterval(()=>{if(!document.hidden){tick();send('beat')}},20000)
  }
  const link=document.getElementById('visitChoice');if(link)link.textContent=label(x)
 }
 function recordSummary(record,initial){
  if(!active||!record||!localId(record.id)||wk()?.demo||isSample(record))return;
  const choice=read();if(!choice.share||active!==choice.visitor)return;
  const id=record.id;
  let x=outbox.get(id)||saved(id);
  // Only previously consented, newly imported records may be updated.
  if(initial?!!x:!x)return;
  const result=analysis(record),rows=eligible(result.rows),{ok,partial,review,miss}=counts(rows);
  const basic=rows.filter(r=>r.group==='基本信息与资料来源'),g=counts(basic);
  const summary={id:x?.last.id||token(),turns:result.turns.length,total:rows.length,ok,partial,review,miss,
   general:[basic.length,g.ok,g.partial,g.review,g.miss],test:x?.last.test??choice.test,
   unknown:rows.filter(r=>r.information==='unknown').length,
   absent:rows.filter(r=>r.status==='review'&&r.information==='absent').length,
   revision:x?.last.revision||1,
   stage:result.rows.some(r=>r.reviewed)?'manual':result.hybrid?'hybrid':'local'};
  if(!valid(summary)){inform('本机问诊已保留，统计超出支持范围。');return}
  if(x){
   if(x.owner!==active||summary.turns!==x.last.turns||JSON.stringify(pack(summary))===JSON.stringify(pack(x.last)))return;
   summary.revision++;x.last=summary
  }else x={owner:active,at:Date.now(),ack:0,first:summary,last:summary};
  outbox.set(id,x);persist(id,x);notice();flush(id)
 }
 function summarize(records){
  if(!active)return;
  tick();for(const r of records)try{recordSummary(r,true)}catch{inform('本机问诊已保留，无法生成统计摘要。')}
 }
 function update(record){
  try{recordSummary(record,false)}catch{inform('本机问诊已保留，无法更新统计摘要。')}
 }
 async function erase(visitor,announce){
  if(removing===visitor)return;
  removing=visitor;
  const done=(await post({visitor,event:'forget'}))===200;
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
  modal('教学使用统计','<p>各项均为自愿选择。关闭统计不影响病历编制和问诊评价。</p>'+
   '<label class="visit-opt"><input id="visitYes" type="checkbox" '+(x.visitor?'checked':'')+'><span><b>分享访问统计</b>记录随机浏览器标识、功能区、访问时间、前台停留时长、登录方式和连接 IP。管理员登录另有安全记录。</span></label>'+
   '<label class="visit-opt"><input id="visitNumbers" type="checkbox" '+(x.share?'checked':'')+(x.visitor?'':' disabled')+'><span><b>另分享新导入问诊的计数</b>按初评和最新判读统计轮次、一般资料和其余要点计数。后续模型判读和人工复核会更新同一份摘要。统计不上传病历、问答、姓名、诊断或文件名。</span></label>'+
   '<label class="visit-opt"><input id="visitTest" type="checkbox" '+(x.test?'checked':'')+(x.visitor?'':' disabled')+'><span><b>标为模拟测试</b>新访问与新导入问诊可在后台与日常使用分开统计。</span></label>'+
   (outbox.size?'<p class="visit-note" role="status">'+outbox.size+' 份计数尚未同步，保存选择后重试。</p>':'')+
   '<p class="visit-note">数据存于问迹首尔主站，IP 保留 7 天，访问与问诊明细保留 30 天。仅经 GitHub 验证的超级管理员可查看完整 IP。关闭访问统计会请求删除本浏览器的统计记录，请在清除浏览器数据前操作。</p>',
   btn('visitOff',x.visitor?'关闭并删除统计':'不参与')+btn('visitSave','保存选择','','primary'));
  $('visitYes').onchange=()=>{for(const t of [$('visitNumbers'),$('visitTest')]){t.disabled=!$('visitYes').checked;if(t.disabled)t.checked=false}}
 }
 function save(off=false){
  if(!enabled)return;
  const x=read(),accept=!off&&$('visitYes')?.checked;
  if(accept&&x.erase){dialog();return}
  const old=x.visitor||x.erase;
  try{
   const val=accept?{visitor:x.visitor||token(),consent:true,share:$('visitNumbers').checked===true,test:$('visitTest')?.checked===true}:old?{erase:old}:{};
   localStorage.setItem(key,JSON.stringify(val));if(!val.share)resetQueue(true)
  }catch{inform('浏览器无法保存设置，请检查本机存储权限。');return}
  shut();const had=session;refresh();if(had&&had===session)resume();
  if(!accept&&old)erase(old,true);else inform(accept?'已保存统计选择。':'未参与使用统计。')
 }
 function label(x){return x.erase?'统计已关 · 重试删除':x.visitor?'统计设置 · 已参与':'自愿参与统计'}
 function link(){return enabled?'<button type="button" class="visit-link" id="visitChoice" data-a="visitOptions">'+label(read())+'</button>':''}
 if(enabled){
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(last!==null)tick(true)}else{refresh();tick()}});
  window.addEventListener('pagehide',()=>{if(last!==null)tick(true)});
  window.addEventListener('pageshow',()=>{refresh();tick()});
  window.addEventListener('storage',e=>{if(e.key===key||!e.key)refresh()});
  window.addEventListener('online',()=>{const x=read();if(x.erase)erase(x.erase,true);else resume()});
  Promise.resolve().then(()=>{refresh();const x=read();if(x.erase)erase(x.erase,false)})
 }
 return {link,dialog,save,summarize,update,view(){if(enabled)Promise.resolve().then(()=>tick())}}
})();
