// Merge into an independent copy. No patient facts leave this browser.
function withChecklist(target,raw){
 const list=copyObj(validateChecklist(raw)),plan=copyObj(target.p),custom=copyObj(target.custom);
 const selectedBank=S.bank(plan),previous=plan.lists||[],lists=previous.filter(l=>l.id!==list.id);
 const prior=previous.find(l=>l.id===list.id);
 lists.push(list);checklistExtensions(lists);
 // The COPD bank expands some mother-list codes and combines H03.05 with H01.04.
 // Never copy a general label or threshold over distinct specialty fields.
 function fieldIds(code){
  if(plan.kind==='copd'&&code==='H03.05')return ['limit'];
  if(EXTRA_CODE.test(code)||selectedBank.byId.has(code))return [code];
  return selectedBank.items.filter(item=>item.code===code).map(item=>item.id)
 }
 // Clear only settings still equal to the older checklist. Preserve
 // independent case-specific edits and unrelated specialty thresholds.
 for(const old of prior?.items||[]){
  const next=list.items.find(x=>x.code===old.code);
  if(!next)continue;
  const base=S.basics.get(old.code);
  for(const id of fieldIds(old.code)){
   const a=plan.entries[id];
   if(!a)continue;
   for(const k of ['minimum','cue','when'])if(old[k]&&!next[k]&&a[k]===old[k])delete a[k];
   if(base&&old.row!==base.rows[0]&&next.row===base.rows[0]&&a.row===old.row)delete a.row;
   if(base&&old.source!==base.source&&next.source===base.source&&a.source===old.source){delete a.source;delete a.mode}
   if(base&&old.mode!==next.mode&&a.mode===old.mode&&next.mode===(base.source==='patient'?'direct':base.source))delete a.mode;
   const x=custom[id];
   if(x){
    if(base&&old.name!==base.name&&next.name===base.name&&x.name===old.name)x.name=S.state(plan,id)?.name||base.name;
    if(old.ask&&!next.ask&&x.ask===old.ask)x.ask=hints[id]||'';
    if(x.name===S.state(plan,id)?.name&&(!x.ask||x.ask===hints[id]))delete custom[id]
   }
  }
 }
 const chosen=new Set(lists.flatMap(l=>l.items.flatMap(x=>fieldIds(x.code))));
 for(const old of prior?.items||[]){
  for(const id of fieldIds(old.code)){
   if(chosen.has(id))continue;
   if(EXTRA_CODE.test(id)){delete plan.entries[id];delete custom[id]}
   else if(selectedBank.byId.has(id))S.setExam(plan,id,false)
  }
 }
 plan.lists=lists;
 const edits=new Map(),modeFor=source=>source==='patient'?'direct':source;
 for(const r of list.items){
  const base=S.basics.get(r.code),ids=fieldIds(r.code);
  if(!ids.length)throw Error('当前病历缺少对应条目 '+r.code+'，请核对清单编号。');
  const defaultMode=base&&modeFor(base.source);
  const changedName=!base||base.name!==r.name;
  const changedSource=!base||base.source!==r.source;
  const changedMode=changedSource||r.mode!==defaultMode;
  const changedRow=!base||base.rows[0]!==r.row;
  if(ids.length>1&&(changedName||changedSource||changedMode||changedRow||r.minimum||r.when||r.cue||r.ask)){
   throw Error(r.code+' 在该病例对应多个专科细项。请保留母表默认值，套用后逐项修改，或新建独立考点。')
  }
  for(const id of ids){
   const c=S.state(plan,id);
   if(!c)throw Error('未找到对应的病历条目 '+r.code);
   const caregiver=S.definition(plan)?.reporter==='family'&&c.source==='patient'&&!plan.entries[id]?.source;
   const source=changedSource?r.source:caregiver?'family':c.source;
   if(c.item.source==='document'&&source!=='document')throw Error(r.code+' 仅支持查阅资料，请核对来源。');
   const patch={exam:true};
   if(changedSource||caregiver)patch.source=source;
   if(changedMode){
    if(!S.possibleModes(plan,source).includes(r.mode))throw Error(r.code+' 的披露时机与该病例的陈述者不符。');
    patch.mode=r.mode
   }else if(c.mode==='closed')patch.mode=source==='patient'&&(c.when||r.when)?'follow':modeFor(source);
   if(changedRow)patch.row=r.row;
   for(const field of ['when','cue','minimum'])if(r[field]||!base)patch[field]=r[field];
   const override=changedName||r.ask?{name:changedName?r.name:(custom[id]?.name||c.name),ask:r.ask||custom[id]?.ask||hints[id]||''}:null;
   if(edits.has(id)){
    const old=edits.get(id);
    if(override&&old.override&&stableText(override)!==stableText(old.override)||
       Object.keys(patch).some(k=>Object.hasOwn(old.patch,k)&&old.patch[k]!==patch[k]))
     throw Error('编号 '+r.code+' 与同一专科考点的设置冲突，请核对后再应用。')
   }
   edits.set(id,{patch,override});S.write(plan,id,patch);
   if(override)custom[id]=override
  }
 }
 plan.id=newKey();plan.title=(plan.title.replace(/^副本 · /,'')+' · '+list.name).slice(0,100);
 const created=makeWork(plan);created.custom=custom;return created
}
const adminUI=(()=>{
 const git='https://github.com/wenjilab/wenjilab.github.io';
 const actions=git+'/actions/workflows/pages.yml';
 const link=(url,name)=>'<a class="wa-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+name+icon('arrowRight')+'</a>';
 const button=(id,label,style='',value='')=>'<button type="button" class="wa-btn '+style+'" data-wa="'+id+'" data-wval="'+esc(value)+'">'+esc(label)+'</button>';
 const menu={cases:'病例管理',drafts:'云端草稿',lists:'问诊清单库',history:'版本与发布',account:'登录与安全'};
 let root=null,account={},target=null,challenge='',tab='cases',restore=[],search='',dept='';
 const chosen=()=>target?target.p.title:'新建一份空白病历';
 const $wa=s=>root?.querySelector(s);
 function message(msg='',good=false){
  const e=$wa('#waNotice');if(!e)return;
  e.textContent=msg;e.hidden=!msg;e.classList.toggle('wa-ok',good);
  if(msg)e.scrollIntoView({block:'nearest'})
 }
 function free(){return !WenjiLists.dirty()||confirm('有尚未保存的清单，确定放弃编辑吗？')}
 function leave(force=false){
  if(!root)return true;
  if(!force&&!free())return false;
  WenjiLists.reset();root.remove();root=null;
  document.body.classList.remove('wa-open');
  for(const id of ['nav','app','lectureStrip'])$(id).inert=false;
  target=null;challenge='';restore=[];drafts=[];timeline=[];relatedState=null;return true
 }
 async function call(path,value={},binary=false){
  const resp=await fetch('/_wenji/admin/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':binary?'application/octet-stream':'application/json','X-Wenji':'admin-v1'},body:binary?value:JSON.stringify(value)});
  if(path==='excel-out'&&resp.ok&&resp.headers.get('content-type')?.includes('spreadsheetml'))return resp.blob();
  const data=await resp.json().catch(()=>null);
  if(!resp.ok||!data){
   if(resp.status===401&&account.active)expire()
   throw Error(data?.error||(resp.status===429?'尝试过于频繁，请稍后再试。':'暂时无法连接管理服务，请稍后重试。'))
  }
  return data
 }
 const api={
  get canArchive(){return account.role==='super'},
  related:list=>showRelated(list),
  read:()=>call('read'),save:l=>call('save',validateChecklist(l)),remove:l=>call('remove',{id:l.id,version:l.version}),
  excelIn:async f=>validateChecklist(await call('excel-in',f,true)),
  excelOut:async l=>download(l.id+'--'+l.version+'.xlsx',await call('excel-out',validateChecklist(l)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  async apply(list){
   const result=withChecklist(target||makeWork(seedProfile(S.create('custom'))),list);
   if(!target){result.p.title=list.name+' · 护理评估';result.p.department=list.dept==='通用'?'':list.dept}
   if(target&&copies.has(target.p))copies.add(result.p);
   if(target&&cloud.has(target.p))cloud.set(result.p,cloud.get(target.p));
   start(result);inform('清单已应用到新病历，请核对口述资料和病例事实。')
  },
  get targetLabel(){return chosen()}
 };
 function start(w){
  const id='managed-'+newKey();leave(true);spaces.set(id,w);caseChange(id)
 }
 function shell(html,logged=false){
  if(!root)return;
  root.innerHTML='<header class="wa-head"><div class="wa-bar"><img src="'+brandCompact+'" alt="问迹"><b>教学管理</b><div class="wa-space"></div>'+
   (logged?'<span class="wa-name">'+esc(identityText())+'</span>'+button('out','退出登录','wa-plain'):'')+button('back','返回工作台','wa-plain')+'</div></header>'+
   (logged?'<div class="wa-strip"><div class="wa-bar" role="navigation" aria-label="教学管理">'+Object.entries(menu).map(([id,label])=>'<button type="button" data-wa="tab" data-wval="'+id+'" aria-current="'+(id===tab?'page':'false')+'">'+label+'</button>').join('')+'</div></div>':'')+
   '<div class="wa-body"><div id="waNotice" role="alert" hidden></div><div id="waView">'+html+'</div></div>';
  root.scrollTop=0
 }
 function drawLogin(){
  if(!root)return;
  shell('<section class="wa-login"><div class="wa-logo">'+markSvg+'</div><h1>问迹教学管理</h1><p>病例编制与问诊清单维护</p>'+
   (challenge?'<div class="wa-ticket">账号 '+esc(loginUid)+' · 本次验证编号 10 分钟内有效<code>'+esc(challenge)+'</code>'+button('copy','复制编号')+' '+link(actions,'打开 GitHub')+'</div><p>请用仓库所有者账号运行工作流，在「管理验证编号」中填写此编号，其余选项保持默认。</p>'+button('status','已验证，继续','wa-primary')+button('cancelAuth','返回密码登录','wa-plain'):
    '<label>管理账号<input id="waUid" name="username" type="text" autocomplete="username" inputmode="numeric" maxlength="5" placeholder="请输入账号" value="'+esc(loginUid)+'"></label><label>管理密码<input id="waPassword" name="password" type="password" autocomplete="current-password" maxlength="128" placeholder="请输入密码"></label>'+button('login','登录','wa-primary')+button('challenge','通过 GitHub 验证管理员','wa-plain'))+
   '<small>仅限教学内容维护人员。普通用户可直接返回工作台。</small></section>')
 }
 function drawAccount(){
  $wa('#waView').innerHTML='<div class="wa-lead"><h1>登录与安全</h1><p>'+esc(identityText())+' · 登录有效期 8 小时</p></div><section class="wa-box wa-security"><h2>管理密码</h2>'+
   (account.verified?'<p>已通过 GitHub 验证。设置密码后可以直接登录，其他管理会话将退出。</p><label>新密码<input type="password" autocomplete="new-password" id="waNew" placeholder="至少 12 个字符" maxlength="128"></label><label>再输入一次<input type="password" autocomplete="new-password" id="waAgain" maxlength="128"></label>'+button('set','保存管理密码','wa-primary'):'<p>要设置或重置密码，请退出登录并通过 GitHub 验证。</p>'+button('out','退出登录'))+'</section>'
 }
 function casesView(){
  const depts=[...new Set(published.cases.map(x=>x.dept))];
  $wa('#waView').innerHTML='<div class="wa-lead"><div><h1>共享病例库</h1><p>'+published.cases.length+' 个病例　·　'+depts.length+' 个专科</p></div><div class="wa-tools">'+button('import','导入标准病例')+button('new','＋ 新建病历','wa-primary')+'</div></div>'+
   '<div class="wa-focus"><div>'+icon('clipboard')+'<strong>'+esc(target?target.p.title:'选择下方病例，或新建病历')+'</strong></div><div class="wa-tools">'+(target?button('edit','编辑副本')+button('export','导出标准病例'):'')+button('tab','选用问诊清单','wa-primary','lists')+'</div></div>'+
   '<div class="wa-filter"><input id="waFind" type="search" aria-label="检索病例" placeholder="检索病例名称、专科或编号" value="'+esc(search)+'"><select id="waDept" aria-label="按专科筛选"><option value="">全部专科</option>'+depts.map(d=>'<option '+(d===dept?'selected':'')+'>'+esc(d)+'</option>').join('')+'</select></div><div id="waCases"></div>';
  renderCases()
 }
 function renderCases(){
  const key=search.toLowerCase().trim();
  const a=published.cases.filter(d=>(!dept||dept===d.dept)&&[d.id,d.dx,d.dept,...d.chiefs,...(d.aliases||[])].join(' ').toLowerCase().includes(key));
  $wa('#waCases').innerHTML=a.map(d=>'<article><div><strong>'+esc(d.dx)+'</strong><small>'+esc(d.dept)+'　·　'+esc(d.id)+'　·　v'+esc(d.version)+'　·　发布者 '+esc(publisherName(d))+'</small></div><div class="wa-tools">'+button('use','套用清单','wa-plain',d.id)+button('revise','修订','',d.id)+button('copyCase','复制','',d.id)+(account.role==='super'&&d.id!=='copd'?button('shelve','下架文件','wa-plain',d.id):'')+'</div></article>').join('')||'<div class="wa-box">没有符合条件的病例。</div>'
 }
 async function history(){
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>版本与发布</h1><p>问迹 v'+APP_VERSION+'　·　病例目录 '+esc(published.revision)+'</p></div></div>'+
   '<section class="wa-box"><h2>发布共享病例</h2><p>当前署名为 '+esc(account.name)+'。请在云端草稿核对问答、评分和打印结果，下载署名版后，保留原文件名并手动提交到 GitHub 的 cases 目录。通过检查后两站自动更新。</p><p>共享库会公开病例及其判读条件。请勿上传个人方案、真实病历、学员记录或保密试题。</p><div class="wa-tools">'+link(git+'/upload/main/cases','提交标准病例')+link(actions,'查看发布与回退')+link(git+'/tags','源码备份')+'</div></section>'+
   '<section class="wa-box"><h2>病例修订记录</h2><p>还原会生成待审核草稿。已导出只表示生成了署名文件，提交后与共享目录一致才显示已上线。</p><div id="waAudit">正在读取…</div></section>'+
   '<section class="wa-box"><h2>问诊清单版本</h2><p>还原会另存为新版本，已有病历仍使用原清单。独立清单仅供管理员使用，套用到共享病例后会随该病例公开。</p><div id="waLog">正在读取…</div></section>';
  const [rows,audit]=await Promise.all([call('history'),cms('history')]);
  if(slot!==$wa('#waView'))return;
  timeline=audit;activity();restore=rows;
  $wa('#waLog').innerHTML=rows.map((r,i)=>'<article><div><strong>'+esc(r.name)+'</strong><small>'+esc(r.id)+' · v'+esc(r.version)+'　'+new Date(r.at*1000).toLocaleString('zh-CN')+'　'+(r.archived?'已归档':'使用中')+'</small></div><div class="wa-tools">'+button('oldX','导出 Excel','',i)+(r.archived&&account.role==='super'?button('restore','还原','',i):'')+'</div></article>').join('')||'还没有保存记录。'
 }
 async function panel(which){
  if(!free())return;
  WenjiLists.reset();tab=which;shell('',true);
  if(tab==='drafts')return showDrafts();
  if(tab==='lists')return WenjiLists.mount($wa('#waView'),api);
  if(tab==='account')return drawAccount();
  if(tab==='history')return history();
  casesView()
 }
 async function status(){
  const res=await call('status');if(!root)return;
  setAccount(res);
  if(!res.active){WenjiLists.reset();drawLogin();if(challenge)message('还没有完成验证。请检查 GitHub 操作是否成功。');return}
  challenge='';
  await panel(res.verified&&!res.password?'account':tab);
 }
 async function action(id,val){
  if(id==='back'){if(leave())routes.sync(true);return}
  if(id==='status')return status();
  if(id==='cancelAuth'){challenge='';drawLogin();return}
  if(id==='challenge'||id==='login'){
   loginUid=$wa('#waUid').value.trim();
   if(!/^\d{5}$/.test(loginUid))throw Error('请输入五位管理账号。')
  }
  if(id==='challenge'){const res=await call('challenge',{uid:loginUid});challenge=res.challenge;drawLogin();return}
  if(id==='copy'){await navigator.clipboard.writeText(challenge);message('已复制验证编号。',true);return}
  if(id==='login'){await call('login',{uid:loginUid,password:$wa('#waPassword').value});return status()}
  if(id==='out'){
   if(!free())return;
   await call('logout');loginUid='';expire(false);return
  }
  if(!account.active)return;
  if(['openDraft','issueDraft','issueBatch','roll','applyMany','allRelated','allDrafts','onlyLinks','goDrafts'].includes(id))return cmsAction(id,val);
  if(id==='set'){
   const password=$wa('#waNew').value;
   if(password!==$wa('#waAgain').value)throw Error('两次输入的密码不一致。');
   await call('password',{password});account.verified=false;account.password=true;drawAccount();message('已更新管理密码。',true);return
  }
  if(id==='tab')return panel(val);
  if(id==='new'){start(makeWork(seedProfile(S.create('custom'))));scope='all';draw();configure();return}
  if(id==='import'){leave(true);routes.sync(true);$('caseFile').click();return}
  if(id==='restore'&&account.role!=='super')throw Error('仅超级管理员可以还原清单。');
  if(id==='restore'||id==='oldX'){
   const r=restore[+val],l=await call('get',{id:r.id,version:r.version});
   if(id==='oldX')return api.excelOut(l);
   const v=restore.filter(x=>x.id===l.id).map(x=>x.version).sort(compareVersions).at(-1).split('.').map(Number);v[2]++;l.version=v.join('.');
   if(confirm('将「'+l.name+'」还原为 v'+l.version+'？')){await api.save(l);await history();message('已还原清单。',true)}return
  }
  if(id==='export'||id==='edit'){
   const w=makeWork(copyObj(target.p));w.custom=copyObj(target.custom);w.p.id=newKey();start(w);
   if(id==='export')caseExportDialog(true);return
  }
  const d=published.cases.find(v=>v.id===val);
  if(!d)return;
  if(id==='shelve'){
   if(d.id==='copd')throw Error('慢阻肺教学示例由系统保留。');
   if(!confirm('生成「'+d.dx+'」的下架文件？提交到 GitHub 并通过发布检查后生效。'))return;
   const {publisher,receipt,...clean}=d;
   const item=await issueCase({...clean,version:nextCaseVersion(d),retired:true,change:'从共享目录下架'},null);
   download(caseFileName(item),JSON.stringify(validateCase(item),null,2),'application/json');return panel('history')
  }
  const fresh=startPlan(d);
  if(id==='use'){target=fresh;return panel('lists')}
  if(id==='copyCase'){copies.add(fresh.p);fresh.p.title=('副本 · '+fresh.p.title).slice(0,100)}
  start(fresh)
 }
 async function open(fromEditor=false,destination){
  if(root)return;
  if(fromEditor)window.history.pushState({},'',siteRoot+'admin');
  target=fromEditor&&['form','docs','data','results'].includes(page)&&!wk().demo?wk():null;
  tab=destination||(target?'lists':'cases');search=dept='';
  document.title='教学管理 · 问迹 WENJI';
  const host=root=document.createElement('div');root.id='wjAdmin';root.setAttribute('role','main');
  document.body.append(root);document.body.classList.add('wa-open');
  for(const id of ['nav','app','lectureStrip'])$(id).inert=true;
  root.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&e.target.id==='waPassword')$wa('[data-wa=login]')?.click()});
  root.addEventListener('input',e=>{if(e.target.id==='waFind'){search=e.target.value;renderCases()}});
  root.addEventListener('change',e=>{if(e.target.id==='waDept'){dept=e.target.value;renderCases()}});
  root.addEventListener('click',async e=>{
   const b=e.target.closest('[data-wa]');if(!b||b.disabled)return;
   b.disabled=true;message();
   try{await action(b.dataset.wa,b.dataset.wval)}
   catch(err){message(err.message)}
   finally{b.disabled=false}
  });
  shell('<div class="wa-login">正在核对管理权限…</div>');
  if(!onMain()){shell('<section class="wa-login"><h1>教学管理</h1><p>请在问迹主站使用管理服务。</p>'+link('https://wenjilab.com/admin','进入问迹管理后台')+'</section>');return}
  try{await status()}catch(e){if(root===host){shell('<section class="wa-login"><h1>教学管理</h1><p>暂时无法连接管理服务。工作台仍可正常使用。</p>'+button('status','重试')+'</section>');message(e.message)}}
 }
 if(online&&window.addEventListener){
  window.addEventListener('pageshow',e=>{if(e.persisted&&root)location.reload()});
  document.addEventListener('visibilitychange',async()=>{
   if(account.active&&document.visibilityState==='visible'){
    try{const res=await call('status');if(!res.active||res.uid!==account.uid)expire()}
    catch(e){message(e.message)}
   }
  })
 }
 const copies=new WeakSet();
 const onMain=()=>online&&location.hostname==='wenjilab.com';
 const identityText=()=>account.name+' · '+account.uid+' · '+(account.role==='super'?'超级管理员':'病例维护');
 const who=uid=>publisherLabels[uid]||'未署名';
 const timeText=x=>new Date(x.at*1000).toLocaleString('zh-CN',{hour12:false});
 const sourceCase=id=>published.cases.find(x=>x.id===id);
 const currentDraft=()=>cloud.get(wk().p)?.item;
 let cloud=new WeakMap(),drafts=[],timeline=[],relatedState=null,loginUid='';
 function setAccount(res){
  if(res.uid!==account.uid)cloud=new WeakMap();
  account=res;
  try{if(res.active)sessionStorage.setItem('wenji-maintenance','1');else sessionStorage.removeItem('wenji-maintenance')}catch{}
 }
 function expire(notify=true){
  setAccount({});target=null;challenge='';drafts=[];timeline=[];restore=[];relatedState=null;tab='cases';WenjiLists.reset();
  if(root){drawLogin();if(notify)message('管理会话已结束，请重新登录。')}
 }
 function editorTools(){
  if(!onMain()||!account.active)return '';
  return (['form','docs'].includes(page)&&!wk().demo?btn('manageSave','保存云端草稿','file'):'')+
    btn('manageDrafts','云端草稿','folder')+btn('adminPanel','选用问诊清单','clipboard')
 }
 async function cms(op,options={}){
  const actor=account.uid;
  if(!onMain()||!account.active||!actor)throw Error('请在主站登录教学管理。');
  const out=await call('cms/'+op,{...options,actor});
  if(account.uid!==actor)throw Error('管理会话已变化，请重新打开。');
  return out
 }
 function requestRow(item,record){
  const {receipt,publisher,...body}=item;
  return {item:body,base:record?.base??(sourceCase(body.id)?.version||''),seq:record?.seq||0}
 }
 function editing(item){
  const row=cloud.get(wk().p);
  return row?.item.id===item.id?row:null
 }
 async function saveDraft(item){
  const plan=wk().p;
  const [row]=await cms('save',{batch:[requestRow(item,editing(item))]});
  cloud.set(plan,row);
  return row
 }
 async function issueCase(item,record=editing(item)){
  const [signed]=await cms('issue',{reviewed:true,batch:[requestRow(item,record)]});
  return signed
 }
 function listSummary(lists){
  return (lists||[]).map(l=>esc(l.name)+' v'+esc(l.version)).join('、')||'病例内置考点'
 }
 async function showDrafts(){
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>云端草稿</h1><p>两位维护者共享。保存草稿不会改变公开病例。当前署名　'+esc(account.name)+'</p></div><div class="wa-tools">'+button('allDrafts','全选 / 取消')+button('issueBatch','下载所选署名包','wa-primary')+'</div></div><div id="waDrafts" class="wa-records">正在读取…</div>';
  const result=await cms('drafts');if(slot!==$wa('#waView'))return;
  drafts=result;
  $wa('#waDrafts').innerHTML=drafts.map((r,i)=>{
   const d=r.item,old=sourceCase(d.id);
   return '<article><label class="wa-choice"><input type="checkbox" data-draft="'+i+'"><span><strong>'+esc(d.dx)+(d.retired?' · 待下架':'')+'</strong>　v'+esc(d.version)+'<small>'+esc(d.dept)+' · '+esc(d.id)+' · '+(old?'线上发布者 '+esc(publisherName(old)):'新增病例')+'</small><small>'+esc(who(r.uid))+' 修订于 '+timeText(r)+(r.exported?' · 已导出，待核对上线':'')+'</small><small>'+listSummary(d.config?.lists)+'</small></span></label><div class="wa-tools">'+(d.retired?'':button('openDraft','继续编辑','',i))+button('issueDraft','下载署名版','wa-primary',i)+'</div></article>'
  }).join('')||'<p>暂无待发布的病例。可在病例管理中修订或新建，完成后通过“方案与文件”保存云端草稿。</p>'
 }
 function activity(){
  $wa('#waAudit').innerHTML=timeline.map((r,i)=>{
   const d=sourceCase(r.id),publishedNow=d&&r.receipt&&d.receipt===r.receipt;
   const state=r.action==='base'?'线上版本存档':r.action==='draft'?'草稿修订':publishedNow?'已上线':'已导出署名版';
   return '<article><div><strong>'+esc(r.dx)+' · v'+esc(r.version)+'</strong><small>'+state+'　·　'+esc(who(r.uid))+'　·　'+timeText(r)+'</small><small>'+listSummary(r.lists)+'</small></div>'+
    (account.role==='super'&&!r.retired?button('roll','还原为草稿','',i):'')+'</article>'
  }).join('')||'<p>暂无病例修订记录。</p>'
 }
 async function downloadRows(rows){
  if(!rows.length)throw Error('请先选择病例。');
  if(!confirm('即将以「'+account.name+'」署名导出 '+rows.length+' 份病例。请确认仅含已核对的模拟教学资料。导出后还需手动提交到 GitHub。'))return;
  const signed=await cms('issue',{reviewed:true,batch:rows.map(r=>requestRow(r.item,r))});
  if(!Array.isArray(signed)||signed.length!==rows.length)throw Error('导出版本数与所选病例不匹配。');
  signed.forEach((x,i)=>{
   const {publisher,receipt,...payload}=validateCase(x);
   if(!receipt||publisher!==account.uid||stableText(payload)!==stableText(rows[i].item))throw Error('导出内容或发布者与所选病例不一致。')
  });
  const file=signed.length===1?caseFileName(signed[0]):'teaching-'+signed[0].receipt.slice(0,16)+'.bundle.json';
  const body=JSON.stringify(signed.length===1?signed[0]:signed);
  if(new Blob([body]).size>2000000)throw Error('病例包超过 2 MB，请分批导出。');
  download(file,body,'application/json');await showDrafts();message('已生成署名文件。请到“版本与发布”手动提交，审核通过后两站自动更新。',true)
 }
 async function showRelated(list){
  if(!free())return;
  WenjiLists.reset();shell('',true);
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>'+esc(list.name)+'　v'+esc(list.version)+'</h1><p>勾选要关联或更新的病例。每个病例会生成新草稿，原有成绩和在用版本保持不变。</p></div>'+button('tab','返回问诊清单库','','lists')+'</div><div id="waRelation">正在比对云端草稿和共享病例…</div>';
  const saved=await cms('drafts');if(slot!==$wa('#waView'))return;
  const pool=new Map(published.cases.map(item=>[item.id,{item}]));
  for(const r of saved)pool.set(r.item.id,r);
  const choices=[...pool.values()].filter(r=>!r.item.retired).map(r=>({...r,prev:r.item.config?.lists?.find(l=>l.id===list.id)}))
   .sort((a,b)=>Number(!!b.prev)-Number(!!a.prev)||Number(b.item.dept===list.dept)-Number(a.item.dept===list.dept));
  relatedState={list,choices};
  const matches=choices.filter(r=>r.prev);
  $wa('#waRelation').innerHTML='<div class="wa-filter"><input type="search" id="waMatch" placeholder="筛选专科、病例名称或编号" aria-label="筛选关联病例">'+button('onlyLinks','已关联 '+matches.length+' 例')+button('allRelated','选择当前结果')+button('applyMany','批量生成草稿','wa-primary')+'</div><section class="wa-records">'+choices.map(({item:d,seq,prev},i)=>{
    const same=prev&&compareVersions(prev.version,list.version)>=0;
    return '<article data-rel="'+i+'"><label class="wa-choice"><input type="checkbox" data-pick="'+i+'" '+(same?'disabled':'')+'><span><strong>'+esc(d.dx)+'</strong>　'+esc(d.dept)+'<small>'+esc(d.id)+'　·　'+(seq?'云端草稿':'线上病例 · 发布者 '+esc(publisherName(d)))+'　·　'+(prev?'已关联 v'+esc(prev.version)+(same?'（无需更新）':' → v'+esc(list.version)):'尚未关联')+'</small></span></label></article>'
   }).join('')+'</section>';
  $wa('#waMatch').oninput=filterRelations
 }
 function filterRelations(){
  const box=$wa('#waMatch'),q=box.value.trim().toLowerCase();
  for(const el of root.querySelectorAll('[data-rel]')){
   const r=relatedState.choices[+el.dataset.rel],d=r.item;
   el.hidden=(!!relatedState.linked&&!r.prev)||![d.id,d.dept,d.dx].join(' ').toLowerCase().includes(q)
  }
 }
 function checkedRows(attr,list){
  return [...root.querySelectorAll('[data-'+attr+']:checked')].map(el=>list[+el.dataset[attr]])
 }
 function selectAll(selector){
  const rows=[...root.querySelectorAll(selector)],all=rows.every(e=>e.checked);
  for(const el of rows)el.checked=!all
 }
 function addPatch(v){const a=v.split('.').map(Number);a[2]++;return a.join('.')}
 async function cmsAction(id,val){
  if(id==='allDrafts')return selectAll('[data-draft]');
  if(id==='openDraft'){
   const row=drafts[+val],w=startPlan(row.item);cloud.set(w.p,row);start(w);return
  }
  if(id==='issueDraft')return downloadRows([drafts[+val]]);
  if(id==='issueBatch')return downloadRows(checkedRows('draft',drafts));
  if(id==='onlyLinks'){relatedState.linked=!relatedState.linked;filterRelations();$wa('[data-wa=onlyLinks]').textContent=relatedState.linked?'显示所有病例':'仅看已关联';return}
  if(id==='allRelated')return selectAll('[data-rel]:not([hidden]) [data-pick]:enabled');
  if(id==='applyMany'){
   const {choices,list}=relatedState,rows=checkedRows('pick',choices);
   if(!rows.length)throw Error('请先选择需要更新的病例。');
   if(!confirm('将「'+list.name+'」v'+list.version+' 套用到 '+rows.length+' 份病例，保存为云端草稿。清单不含患者回答，请逐例核对新增考点。'))return;
   const batch=rows.map(r=>{
    const d=r.item;
    try{
     const w=withChecklist(startPlan(d),list);
     w.p.title=d.config?.title||d.dx+' · 护理评估';
     const item=makeTeachingCase(w.p,w.custom,{mode:'draft',id:d.id,version:r.seq?d.version:addPatch(d.version),dx:d.dx,dept:d.dept,chief:d.chiefs[0],change:'关联 '+list.name+' v'+list.version});
     return requestRow(item,r.seq?r:null)
    }catch(e){throw Error(d.dx+' · '+e.message)}
   });
   await cms('save',{batch});await panel('drafts');message('已保存 '+batch.length+' 份关联草稿，请逐份核对后导出。',true);return
  }
  if(id==='roll'&&account.role==='super'){
   const src=timeline[+val],d=sourceCase(src.id);
   const [old,saved]=await Promise.all([cms('version',{seq:src.seq}),cms('drafts')]);
   const prior=saved.find(x=>x.item.id===src.id);
   const v=[d?.version,prior?.item.version,...timeline.filter(x=>x.id===src.id).map(x=>x.version)].filter(Boolean).sort(compareVersions).at(-1);
   if(!confirm('将「'+src.dx+'」v'+src.version+' 恢复为新草稿 v'+addPatch(v)+'？当前草稿会保留在修订记录中。'))return;
   const item={...old.item,version:addPatch(v),change:'还原自 v'+src.version};
   delete item.retired;
   await cms('rollback',{from:src.seq,batch:[requestRow(item,prior)]});await panel('drafts');message('已还原为新草稿。共享目录尚未更改。',true);return
  }
 }
 try{
  if(onMain()&&sessionStorage.getItem('wenji-maintenance')==='1'&&!location.pathname.includes('/admin')){
   call('status').then(res=>{if(!root)setAccount(res)}).catch(()=>{})
  }
 }catch{}
 return {open,leave,isOpen:()=>!!root,identity:()=>({...account}),isCopy:()=>copies.has(wk().p),editorTools,currentDraft,saveDraft,issueCase}

})();
