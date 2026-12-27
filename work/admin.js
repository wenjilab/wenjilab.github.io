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
 const menu={cases:'病例管理',lists:'问诊清单库',history:'版本与发布',account:'登录与安全'};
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
  target=null;challenge='';account={};restore=[];return true
 }
 async function call(path,value={},binary=false){
  const resp=await fetch('/_wenji/admin/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':binary?'application/octet-stream':'application/json','X-Wenji':'admin-v1'},body:binary?value:JSON.stringify(value)});
  if(path==='excel-out'&&resp.ok&&resp.headers.get('content-type')?.includes('spreadsheetml'))return resp.blob();
  const data=await resp.json().catch(()=>null);
  if(!resp.ok||!data){
   if(root&&resp.status===401&&account.active){account={password:account.password};target=null;restore=[];tab='cases';WenjiLists.reset();drawLogin();message('登录已过期，请重新登录。')}
   throw Error(data?.error||(resp.status===429?'尝试过于频繁，请稍后再试。':'暂时无法连接管理服务，请稍后重试。'))
  }
  return data
 }
 const api={
  read:()=>call('read'),save:l=>call('save',validateChecklist(l)),remove:l=>call('remove',{id:l.id,version:l.version}),
  excelIn:async f=>validateChecklist(await call('excel-in',f,true)),
  excelOut:async l=>download(l.id+'--'+l.version+'.xlsx',await call('excel-out',validateChecklist(l)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  async apply(list){
   const result=withChecklist(target||makeWork(seedProfile(S.create('custom'))),list);
   if(!target){result.p.title=list.name+' · 护理评估';result.p.department=list.dept==='通用'?'':list.dept}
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
   (logged?'<span class="wa-name">HF0520</span>'+button('out','退出登录','wa-plain'):'')+button('back','返回工作台','wa-plain')+'</div></header>'+
   (logged?'<div class="wa-strip"><div class="wa-bar" role="navigation" aria-label="教学管理">'+Object.entries(menu).map(([id,label])=>'<button type="button" data-wa="tab" data-wval="'+id+'" aria-current="'+(id===tab?'page':'false')+'">'+label+'</button>').join('')+'</div></div>':'')+
   '<div class="wa-body"><div id="waNotice" role="alert" hidden></div><div id="waView">'+html+'</div></div>';
  root.scrollTop=0
 }
 function drawLogin(){
  if(!root)return;
  shell('<section class="wa-login"><div class="wa-logo">'+markSvg+'</div><h1>问迹教学管理</h1><p>维护共享病例与问诊清单</p>'+
    (account.password?'<label>管理密码<input id="waPassword" type="password" autocomplete="current-password" minlength="12" maxlength="128"></label>'+button('login','登录','wa-primary'):'')+
    (challenge?'<div class="wa-ticket">本次验证编号 · 10 分钟内有效<code>'+esc(challenge)+'</code>'+button('copy','复制编号')+' '+link(actions,'打开 GitHub')+'</div><p>使用 HF0520 进入 Run workflow，在「管理验证编号」中粘贴上方编号，保留其他默认值并运行。完成后回到这里。</p>'+button('status','已验证，继续','wa-primary')+button('challenge','重新生成编号','wa-plain'):button('challenge',account.password?'用 GitHub 验证或重设密码':'通过 GitHub 验证管理员',account.password?'wa-plain':'wa-primary'))+
    '<small>仅供教学内容维护者使用。教师和学生可直接进入工作台。</small></section>')
 }
 function drawAccount(){
  $wa('#waView').innerHTML='<div class="wa-lead"><h1>登录与安全</h1><p>管理员 HF0520 · 登录有效期 8 小时</p></div><section class="wa-box wa-security"><h2>管理密码</h2>'+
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
  $wa('#waCases').innerHTML=a.map(d=>'<article><div><strong>'+esc(d.dx)+'</strong><small>'+esc(d.dept)+'　·　'+esc(d.id)+'　·　v'+esc(d.version)+'</small></div><div class="wa-tools">'+button('use','套用清单','wa-plain',d.id)+button('revise','修订','',d.id)+button('copyCase','复制','',d.id)+button('shelve','下架文件','wa-plain',d.id)+'</div></article>').join('')||'<div class="wa-box">没有符合条件的病例。</div>'
 }
 async function history(){
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>版本与发布</h1><p>问迹 v'+APP_VERSION+'　·　病例目录 '+esc(published.revision)+'</p></div></div>'+
   '<section class="wa-box"><h2>发布共享病例</h2><p>先在病历编制中导出标准病例，检查新版本的评分和打印内容。审核通过后，将原文件名的 JSON 提交至 GitHub 的 cases 目录。下架文件也按此方式提交。</p><p>共享库会公开病例及其判读条件。请勿上传个人方案、真实病历、学员记录或保密试题。</p><div class="wa-tools">'+link(git+'/upload/main/cases','提交标准病例')+link(actions,'查看发布与回退')+link(git+'/tags','源码备份')+'</div></section>'+
   '<section class="wa-box"><h2>问诊清单版本</h2><p>还原会另存为新版本，已有病历仍使用原清单。独立清单仅供管理员使用，套用到共享病例后会随该病例公开。</p><div id="waLog">正在读取…</div></section>';
  const rows=await call('history');
  if(slot!==$wa('#waView'))return;
  restore=rows;
  $wa('#waLog').innerHTML=rows.map((r,i)=>'<article><div><strong>'+esc(r.name)+'</strong><small>'+esc(r.id)+' · v'+esc(r.version)+'　'+new Date(r.at*1000).toLocaleString('zh-CN')+'　'+(r.archived?'已归档':'使用中')+'</small></div><div class="wa-tools">'+button('oldX','导出 Excel','',i)+(r.archived?button('restore','还原','',i):'')+'</div></article>').join('')||'还没有保存记录。'
 }
 async function panel(which){
  if(!free())return;
  WenjiLists.reset();tab=which;shell('',true);
  if(tab==='lists')return WenjiLists.mount($wa('#waView'),api);
  if(tab==='account')return drawAccount();
  if(tab==='history')return history();
  casesView()
 }
 async function status(){
  const res=await call('status');if(!root)return;
  account=res;
  if(!res.active){WenjiLists.reset();drawLogin();if(challenge)message('还没有完成验证。请检查 GitHub 操作是否成功。');return}
  challenge='';
  await panel(res.verified&&!res.password?'account':tab);
 }
 async function action(id,val){
  if(id==='back'){if(leave())routes.sync(true);return}
  if(id==='status')return status();
  if(id==='challenge'){const res=await call('challenge');challenge=res.challenge;drawLogin();return}
  if(id==='copy'){await navigator.clipboard.writeText(challenge);message('已复制验证编号。',true);return}
  if(id==='login'){await call('login',{password:$wa('#waPassword').value});return status()}
  if(id==='out'){
   if(!free())return;
   await call('logout');WenjiLists.reset();account={password:account.password};target=null;restore=[];tab='cases';drawLogin();return
  }
  if(!account.active)return;
  if(id==='set'){
   const password=$wa('#waNew').value;
   if(password!==$wa('#waAgain').value)throw Error('两次输入的密码不一致。');
   await call('password',{password});account.verified=false;account.password=true;drawAccount();message('已更新管理密码。',true);return
  }
  if(id==='tab')return panel(val);
  if(id==='new'){start(makeWork(seedProfile(S.create('custom'))));scope='all';draw();configure();return}
  if(id==='import'){leave(true);routes.sync(true);$('caseFile').click();return}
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
   const item={...d,version:nextCaseVersion(d),retired:true,change:'从共享目录下架'};
   download(caseFileName(item),JSON.stringify(validateCase(item),null,2),'application/json');return panel('history')
  }
  const fresh=startPlan(d);
  if(id==='use'){target=fresh;return panel('lists')}
  if(id==='copyCase'){fresh.p.title=('副本 · '+fresh.p.title).slice(0,100)}
  start(fresh)
 }
 async function open(fromEditor=false){
  if(root)return;
  if(fromEditor)window.history.pushState({},'',siteRoot+'admin');
  target=fromEditor&&['form','docs','data','results'].includes(page)&&!wk().demo?wk():null;
  tab=target?'lists':'cases';search=dept='';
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
  if(location.hostname==='home.wenjilab.com'){shell('<section class="wa-login"><h1>教学管理</h1><p>请在问迹主站使用管理服务。</p>'+link('https://wenjilab.com/admin','进入问迹管理后台')+'</section>');return}
  try{await status()}catch(e){if(root===host){shell('<section class="wa-login"><h1>教学管理</h1><p>暂时无法连接管理服务。工作台仍可正常使用。</p>'+button('status','重试')+'</section>');message(e.message)}}
 }
 if(online&&window.addEventListener){
  window.addEventListener('pageshow',e=>{if(e.persisted&&root)location.reload()});
  document.addEventListener('visibilitychange',async()=>{
   if(root&&account.active&&document.visibilityState==='visible'){
    try{if(!(await call('status')).active&&root){account={password:account.password};target=null;restore=[];WenjiLists.reset();drawLogin()}}
    catch(e){message(e.message)}
   }
  })
 }
 return {open,leave,isOpen:()=>!!root}
})();
