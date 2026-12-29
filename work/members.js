// Accounts are served only by the HTTPS primary. No credential, phone number or
// account identifier is persisted by the workspace or included in shared URLs.
const memberUI=(()=>{
 const primary=online&&location.origin==='https://wenjilab.com';
 const isMainLink='https://wenjilab.com/?signin=1';
 let user={},generation=0,sending=false,started=false,checkTimer;
 const isAdmin=u=>u.active&&['super','editor'].includes(u.role);
 const display=()=>String(user.name||user.uid||'');
 function label(){
  if(!user.active)return icon('user')+'<span>用户登录</span>';
  return icon('user')+'<span class="wj-handle">'+esc(display())+'</span>'+(user.name?'<small>'+esc(user.uid)+'</small>':'')
 }
 function slot(home){
  if(home&&!primary)return '<a href="'+isMainLink+'" target="_blank" rel="noopener noreferrer" class="btn wj-user" aria-label="用户登录" title="前往问迹主站登录，当前页面仍保留">'+label()+'</a>';
  return '<button class="btn wj-user" '+act('userAccess')+' id="wjUser" data-home="'+Number(home)+'" '+(!home&&!user.active?'hidden':'')+' title="'+esc(user.active?display()+' · '+user.uid:'登录或注册问迹账号')+'">'+label()+'</button>'
 }
 function greeting(){
  if(!user.active)return '';
  return '<strong>'+esc(display())+'</strong>欢迎您，这是您今天第'+esc(user.todayLogins)+'次登录，请开启病历编制吧！'
 }
 function welcome(){return '<p class="wj-greeting" aria-live="polite" id="wjGreeting">'+greeting()+'</p>'}
 function paint(){
  const el=$('wjUser'),g=$('wjGreeting');
  if(el){el.hidden=el.dataset.home!=='1'&&!user.active;el.title=user.active?display()+' · '+user.uid:'登录或注册问迹账号';el.innerHTML=label()}
  if(g)g.innerHTML=greeting()
 }
 async function api(path,data={}){
  if(!primary)throw Error('请前往问迹主站登录。');
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),18000);
  try{
   const response=await fetch('/_wenji/admin/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
    headers:{'Content-Type':'application/json','X-Wenji':'admin-v1'},body:JSON.stringify(data),signal:ctrl.signal});
   const result=await response.json().catch(()=>null);
   if(!response.ok||!result){
    const e=Error(result?.error||(response.status===429?'操作频繁，请稍后再试。':'暂时无法使用账号服务，请稍后重试。'));
    e.code=response.status;throw e
   }
   return result
  }finally{clearTimeout(timer)}
 }
 function update(res,notify=false){
  const prev=user;
  user=res?.active&&res.uid?{...res,uid:String(res.uid),todayLogins:Math.max(0,Number(res.todayLogins)||0)}:{};
  if(!adminUI.isOpen())adminUI.acceptUser(user);
  paint();
  if(notify||prev.uid!==user.uid)visitStats.identity?.();
  if(prev.active&&prev.uid!==user.uid&&$('pop').open&&$('wjMyAccount'))shut();
  if(user.active){clearTimeout(checkTimer);checkTimer=setTimeout(()=>refresh(),10*60000)}
 }
 async function refresh(){
  if(!primary||sending||adminUI.isOpen())return;
  const id=++generation;
  try{const res=await api('members/status');if(generation===id&&!adminUI.isOpen())update(res)}catch{/* Keep the local editor available if offline. */}
 }
 function adminChanged(res){
  if(!primary)return;
  generation++;
  if(res.active)update(res,true);
  else if(isAdmin(user))update({},true)
 }
 function start(){
  if(started||!primary)return;started=true;
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  const redirect=new URL(location.href).searchParams.get('signin')==='1'&&page==='home';
  if(redirect)window.history.replaceState(window.history.state,'',siteRoot);
  refresh().finally(()=>{if(redirect&&!$('pop').open&&!adminUI.isOpen())open()})
 }
 function field(id,name,kind,autofill,example,max=128,extra=''){
  return '<label class="wj-field"><span>'+name+'</span><input id="wm'+id+'" type="'+kind+'" name="'+id.toLowerCase()+'" placeholder="'+example+'" maxlength="'+max+'" autocomplete="'+autofill+'" '+extra+'></label>'
 }
 const small=(label,m)=>btn('memberMode',label,'','link wj-switch',m);
 function open(mode='login',note=''){
  if(!primary)return;
  if(user.active){
   modal('我的账号','<section id="wjMyAccount"><div class="wj-profile-icon">'+icon('user')+'</div><h3>'+esc(display())+'</h3><p>账号 '+esc(user.uid)+'　·　今日登录 '+esc(user.todayLogins)+' 次</p></section>'+
    '<p class="wj-help">退出后，病历和问诊记录仍保留在这台设备的当前浏览器中。共用设备请先导出并清除本地资料，退出后清除本站 Cookie。</p><p role="alert" id="wmError"></p>',
    btn('memberExit','退出登录','','link')+(isAdmin(user)?btn('memberAdmin','教学管理','grid','primary'):btn('close','完成','check','primary')),'wj-auth');return
  }
  const register=mode==='register',reset=mode==='reset',login=!reset&&!register,phone=!login;
  const title=login?'用户登录':register?'注册账号':'找回密码';
  const content='<div id="wmForm" data-mode="'+mode+'">'+
   (login?field('Uid','账号或用户名','text','username','请输入账号或用户名',48,'autocapitalize="off" spellcheck="false"'):'')+
   (register?field('Name','用户名','text','username','请输入用户名',24,'required autocapitalize="off" spellcheck="false"'):'')+
   (phone?field('Phone',reset?'注册手机号':'手机号','tel','tel-national','请输入 11 位手机号',11,'inputmode="numeric"'):'')+
   (reset?'<div id="wmWhich" hidden>'+field('Uid','该手机号关联多个账号，请指定其中一个','text','username','账号或用户名',48)+'</div>':'')+
   field('Password',reset?'新密码':'密码','password',login?'current-password':'new-password',login?'请输入密码':'至少 9 位，含英文字母和数字')+
   (!login?field('Again',reset?'确认新密码':'确认密码','password','new-password','请再次输入密码'):'')+
   (register?'<p class="wj-help">用户名必填，不能与已有用户重名。注册成功后，系统从 10200 开始依次分配账号。用户名和账号都可用于登录。手机号用于找回密码。</p>':'')+
   (reset?'<p class="wj-help">请使用近 90 天内注册或登录过的浏览器。清除 Cookie、使用无痕模式或换设备后，无法仅凭手机号重置。管理员请通过 GitHub 验证。</p>':'')+
   (login?'<div class="wj-pair">'+small('注册账号','register')+small('忘记密码？','reset')+'</div>':'')+
   (register?'<label class="wj-consent"><input id="wmAgree" type="checkbox"><span>同意问迹（HF FENG）在腾讯云韩国首尔服务器处理账号、用户名、密码验证信息和手机号校验值，用于登录和找回密码。可联系 24984@qq.com 申请查询、更正或删除。</span></label>':'')+
   '<div role="alert" id="wmError"></div>'+btn('memberSubmit',login?'登录':register?'注册并登录':'重置密码','','primary wj-submit')+
   (login?'<p class="wj-help">病历和问诊记录保存在当前浏览器，登录后不会上传或同步到其他设备。</p><div class="wj-alt">'+btn('memberAdmin','管理员验证','shield','link')+'</div>':'<div class="wj-alt">'+small('返回登录','login')+'</div>')+'</div>';
  modal(title,content,'','wj-auth');
  const form=$('wmForm');
  form.addEventListener('keydown',e=>{
   if(e.key==='Enter'&&e.target.tagName==='INPUT'&&e.target.type!=='checkbox'&&!e.isComposing){e.preventDefault();e.stopPropagation();submit()}
  });
  if(note){$('wmError').className='wj-good';$('wmError').textContent=note}
  form.querySelector('input').focus()
 }
 function message(err){
  const el=$('wmError');if(!el)return;
  el.className='';el.textContent=err instanceof TypeError||err.name==='AbortError'?'网络未连接或请求超时，请稍后再试。':err.message;
 }
 async function submit(){
  const form=$('wmForm');if(!form||sending)return;
  const mode=form.dataset.mode,login=mode==='login',register=mode==='register';
  const uid=$('wmUid')?.value.trim()||'',name=$('wmName')?.value.normalize('NFKC').trim()||'',phone=$('wmPhone')?.value.trim(),password=$('wmPassword').value;
  const submitButton=form.querySelector('.wj-submit');
  try{
   if(login&&(!uid||!password))throw Error('请填写账号或用户名和密码。');
   if(register){
    if(!name)throw Error('请填写用户名。');
    if(!/^[\u3400-\u9fffA-Za-z0-9_.-]{1,24}$/.test(name)||!/[\u3400-\u9fffA-Za-z]/.test(name))
     throw Error('用户名最多 24 个字符，限中英文、数字、点、下划线和短横线，至少包含一个汉字或字母。')
   }
   if(!login){
    if(!/^1[3-9]\d{9}$/.test(phone))throw Error('请输入 11 位大陆手机号。');
    if([...password].length<9||!/[0-9]/.test(password)||!/[a-z]/i.test(password))throw Error('密码至少 9 位，需同时包含英文字母和数字。');
    if(password!==$('wmAgain').value)throw Error('两次密码输入不一致。');
    if(register&&!$('wmAgree').checked)throw Error('请先阅读并确认账号信息的处理方式。');
   }
   sending=true;generation++;submitButton.disabled=true;$('wmError').textContent='';
   const data=login?{uid,password}:register?{name,phone,password}:{phone,password,...(uid?{uid}:{})};
   const res=await api('members/'+mode,data);
   if(mode==='reset'){
    if($('wmForm')===form)open('login','密码已更新，请使用新密码登录。');
    return
   }
   if(!res.active||!res.uid)throw Error('未能建立会话，请重试。');
   update(res,true);if($('wmForm')===form)shut();
   if(register)modal('注册成功','<section id="wjMyAccount"><p>您的问迹账号</p><strong class="wj-uid">'+esc(res.uid)+'</strong><p class="wj-help">下次可用此账号或用户名「'+esc(res.name)+'」登录。浏览器保留 90 天的找回凭证，共用设备退出后请清除本站 Cookie。</p></section>',btn('close','开始编制','check','primary'),'wj-auth');
   else if(isAdmin(res))await adminUI.open(true,'overview')
  }catch(e){
   if($('wmForm')!==form)return;
   if(register&&(!name||e.code===409||e.message?.includes('用户名')))$('wmName').focus();
   if(mode==='reset'&&e.code===409)$('wmWhich').hidden=false;
   message(e)
  }finally{sending=false;submitButton.disabled=false}
 }
 async function logout(){
  if(sending)return;
  try{sending=true;generation++;await api('logout');update({},true);shut();inform('已退出登录，病历仍保存在本机。')}
  catch(e){message(e)}finally{sending=false}
 }
 return {primary,slot,welcome,open,submit,start,logout,adminChanged,refresh}
})();
