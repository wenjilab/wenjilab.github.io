// The public source, personal templates and already opened plans are separate.
let published=LIBRARY_SEED,localCases=new Map(),stagedLibrary=null,waitingCatalog=null;
let polling=false,libraryError=false,justExported=null;
const online=typeof getPublished==='function';
const recordVersions=q=>({caseId:q.templateKey||q.id,caseVersion:q.unversioned?'未标注':S.definition(q)?.version||'本地草稿',checklist:LIST_VERSION,rules:RULES_VERSION,app:APP_VERSION});
function versionText(q){
 const d=S.definition(q);
 return q.unversioned?'旧版 · 未标注':d?'模板 v'+d.version:'本地草稿'
}
function matchingSpace(d,chief){
 const match=w=>!w.demo&&!w.p.unversioned&&sameTemplate(S.definition(w.p),d)&&(!chief||w.p.chief===chief);
 if(match(wk()))return [activeId,wk()];
 return [...spaces].find(([,w])=>match(w))
}
function catalogRows(batch,local){
 const all=new Map(batch.cases.map(d=>[d.id,d]));
 for(const [id,d] of local)all.set(id,d);
 return [...all.values()].sort((a,b)=>a.sort-b.sort||a.id.localeCompare(b.id))
}
function installDirectory(batch,previews){
 const next=checkedCases(catalogRows(batch,previews));
 // Do all checks before touching the current list or any open work.
 for(const d of next)S.bank(S.createFromTemplate(d.id,d.chiefs[0],d));
 rememberPublished(batch.cases);
 published=batch;localCases=previews;
 S.templates.clear();
 for(const d of next)S.templates.set(d.id,d);
 CATALOG.cases=next;N.refresh();
 typeCat='全部';caseQuery=deptFilter='';caseDisplay=caseDisplay==='list'?'list':'card';
 for(const id of bookmarks)if(!S.templates.has(id))bookmarks.delete(id);
}
function setDirectory(batch,previews){
 installDirectory(batch,previews);shut();goto('cases')
}
function describeChanges(from,to){
 const old=new Map(from.map(d=>[d.id,d]));
 const updates=[],added=[];
 for(const d of to){
  const prev=old.get(d.id);
  if(!prev)added.push(d);
  else if(!sameTemplate(d,prev))updates.push([prev,d]);
  old.delete(d.id);
 }
 return {added,updates,removed:[...old.values()]}
}
function summaryChanges(delta){
 return '新增 '+delta.added.length+' 例 · 修订 '+delta.updates.length+' 例 · 下架 '+delta.removed.length+' 例'
}
function changeList(delta){
 return '<div class="lib-changes">'+[
  ...delta.added.map(d=>['新增',d.dx,'v'+d.version]),
  ...delta.updates.map(([a,b])=>['修订',b.dx,'v'+a.version+' → v'+b.version]),
  ...delta.removed.map(d=>['下架',d.dx,'v'+d.version])
 ].map(([k,n,desc])=>'<div><span>'+k+'</span><b>'+esc(n)+'</b><small>'+esc(desc)+'</small></div>').join('')+'</div>'
}
function libraryNotice(){
 let messages=[];
 if(waitingCatalog)messages.push('共享库有新版本，'+summaryChanges(describeChanges(published.cases,waitingCatalog.cases))+'。');
 if(localCases.size)messages.push('含 '+localCases.size+' 个本地病例模板。');
 if(libraryError)messages.push('更新检查失败，当前病例仍可使用。');
 if(!messages.length)return '';
 return '<div class="lib-notice between wrap"><span>'+esc(messages.join(' '))+'</span>'+btn('catalogTools',waitingCatalog?'查看更新':'病例库管理','grid','link')+'</div>'
}
function catalogDialog(){
 const delta=waitingCatalog&&describeChanges(published.cases,waitingCatalog.cases);
 const scope=online?'共享病例库':'离线病例库';
 const pending=delta?`<section class="release-box"><h3>${summaryChanges(delta)}</h3>${changeList(delta)}
 <p>新目录只用于新开方案。已打开的方案与评价继续使用原模板。</p>${btn('acceptCatalog','应用目录更新','check','primary')}</section>`:'';
 modal('病例库管理',`<div class="lib-overview">
 <div class="between wrap"><h3>${scope}</h3>${online?btn('checkCatalog',polling?'正在检查…':'检查更新','swap','soft'):''}</div>
 <p>${published.cases.length} 个病例　·　目录版本 <code>${esc(published.revision.slice(0,8))}</code></p>
 <small>${online?'打开页面时读取最新目录，也可以手动检查更新。':'可导入标准病例试用。此离线副本不会自动连接网站。'}</small></div>
 ${pending}
 <div class="lib-actions">${btn('readCases','导入本地病例','upload','choice')+btn('newCaseFile','导出当前标准病例','download','choice')}</div>
 ${localCases.size?`<div class="lib-notice between wrap"><span>本地模板 ${localCases.size} 例</span>${btn('clearPreviews','移除本地模板','x','link')}</div>`:''}
 <h4>更新共享病例库</h4><p>由维护者将核对后的署名版标准病例 JSON 提交到 GitHub 仓库的 <code>cases/</code> 目录。网站构建通过后，其他人可在同一网址读取更新。</p>
 ${note('导入的模板仅供本机使用。请勿将完整方案、问诊文本或评价结果上传到共享仓库。')}`,btn('close','关闭'))
}
async function checkCatalog(manual=false){
 if(!online||polling)return;
 polling=true;
 if(manual)catalogDialog();
 try{
  const next=await getPublished(published.revision);
  if(next){
   checkedCases(next.cases);
   for(const [before,after] of describeChanges(published.cases,next.cases).updates){
    if(before.kind!==after.kind||sameVersion(before,after))throw Error('同编号的病例类型或版本冲突，请重新发布更高版本。')
   }
  }
  waitingCatalog=next;libraryError=false;
  if(manual&&!next)inform('已是最新目录。');
  if(next&&!manual)inform('共享病例库有更新，可在“病例库管理”中查看。')
 }catch(e){
  libraryError=true;waitingCatalog=null;
  if(manual)inform('暂时无法更新，继续使用当前目录。请稍后重试。')
 }finally{
  polling=false;
  if(page==='cases'&&$('libraryNotice'))$('libraryNotice').innerHTML=libraryNotice();
  if($('pop').open&&$('pop').querySelector('.lib-overview'))catalogDialog()
 }
}
function applyCatalog(){
 if(!waitingCatalog)return;
 const next=waitingCatalog,keep=new Map(localCases);
 // A published version supersedes an equal or older local preview.
 for(const d of next.cases)if(keep.has(d.id)&&compareVersions(d.version,keep.get(d.id).version)>=0)keep.delete(d.id);
 waitingCatalog=null;
 setDirectory(next,keep);
 inform('共享目录已更新。已打开的方案保留原版本。')
}
function stageDefinitions(list){
 if(!list.length)throw Error('没有可导入的病例。');
 const merged=new Map(localCases),seen=new Set();
 let duplicates=0;
 for(const d of checkedCases(list)){
  if(d.retired)throw Error('下架文件仅供发布，无需导入本机。');
  const prev=S.templates.get(d.id);
  if(prev){
   if(prev.kind!==d.kind)throw Error('同一编号不能更换清单类型。');
   const cmp=compareVersions(d.version,prev.version);
   if(!cmp&&stableText(d)===stableText(prev)){duplicates++;continue}
   if(cmp<=0)throw Error('「'+d.dx+'」的版本须高于 v'+prev.version+'，或作为新病例另存。')
  }
  merged.set(d.id,d);seen.add(d.id)
 }
 if(!seen.size){inform('已存在相同版本的病例。');return}
 const delta=describeChanges(CATALOG.cases,catalogRows(published,merged));
 stagedLibrary={merged,ids:[...seen],revision:published.revision,base:localCases};
 modal('确认导入病例',`<h3>${summaryChanges(delta)}</h3>${changeList(delta)}
 <p>${duplicates?'已跳过 '+duplicates+' 个相同文件。':''}导入后可以在病例库中打开新版本。已打开的方案、问答和复核结论保持原样。</p>
 ${note('确认后加入本机病例库。同编号的共享模板更新到相同或更高版本时会优先显示，已建方案仍保留原版本。')}`,
 btn('close','取消')+btn('acceptLocalCases','加入本机病例库','check','primary'))
}
async function previewCases(files){
 if(!files.length)return;
 try{
  if(files.reduce((n,f)=>n+f.size,0)>16000000)throw Error('本批文件超过 16 MB，请分批导入。');
  const list=[];
  for(const file of files){
   if(file.size>2000000)throw Error('标准病例文件上限为 2 MB。');
   list.push(JSON.parse((await file.text()).replace(/^\uFEFF/,'')))
  }
  stageDefinitions(list)
 }catch(e){stagedLibrary=null;modal('未导入任何病例','<p>'+esc(e instanceof SyntaxError?'无法读取 JSON 文件。请使用未修改的标准病例。':e.message)+'</p>',btn('close','关闭'))}
}
function applyLocal(){
 const pending=stagedLibrary;stagedLibrary=null;
 if(!pending||pending.revision!==published.revision||pending.base!==localCases)throw Error('目录已变动，请重新选择文件。');
 setDirectory(published,pending.merged);
 if(pending.ids.length===1){
  const d=S.templates.get(pending.ids[0]);
  setup(d.id)
 }else inform('已加入 '+pending.ids.length+' 个本地病例。')
}
function clearLocalCases(){
 if(!confirm('移除本机导入的全部标准病例模板？已建立的个人方案和问诊记录会保留。'))return;
 setDirectory(published,new Map());inform('已恢复原目录，已打开的方案继续保留。')
}
function nextCaseVersion(d){
 const current=S.templates.get(d.id),anchor=current&&compareVersions(current.version,d.version)>0?current:d;
 const a=anchor.version.split('.').map(Number);a[2]++;return a.join('.')
}
let releaseContext=null;
function currentPublisher(){
 if(!online||typeof adminUI==='undefined')return '';
 const account=adminUI.identity?.();
 return account?.active&&Object.hasOwn(publisherLabels,account.uid)?account.uid:''
}
function setReleaseMode(mode){
 const revise=mode==='revise'&&def(),draft=releaseContext?.draft;
 $('releaseId').value=draft?draft.id:revise?def().id:$('releaseId').dataset.newId;
 $('releaseId').readOnly=!!(revise||draft);
 $('releaseVersion').value=draft?draft.version:revise?nextCaseVersion(def()):'1.0.0';
 updateFileName()
}
function updateFileName(){
 const id=$('releaseId').value.trim(),version=$('releaseVersion').value.trim();
 $('releasePath').textContent=KEY_OK.test(id)&&VER_OK.test(version)?'cases/'+caseFileName({id,version}):'请核对编号和版本号'
}
function caseExportDialog(revise=false){
 const d=def(),q=p(),canRevise=d&&!q.unversioned&&S.templates.has(d.id)&&sameTemplate(d,S.templates.get(d.id));
 const owner=currentPublisher(),draft=owner&&adminUI.currentDraft?.();
 releaseContext={owner,draft:draft||null,plan:q};
 const code='case-'+newKey().replace(/-/g,'').slice(0,12).toLowerCase();
 const title=draft?.dx||d?.dx||q.title,chief=q.chief||draft?.chiefs[0]||S.state(q,S.chiefId(q))?.value||'';
 const tools=owner?btn('downloadSigned','下载署名版','download')+btn('cloudSaveCase','保存云端草稿','file','primary'):'';
 modal('导出标准病例',`<div class="lib-export">
 <div class="release-credit">${publisherCredit(d)}${owner?'<b>本次署名　'+esc(publisherLabels[owner])+'</b>':''}</div>
 <p>仅导出病例模板、考点、披露方式和建议问法。文件不包含问诊记录、复核意见或个人得分。${hasProfile(q)?'一般资料保留生成条件，下次新建时重新生成；如需保存当前患者，请导出个人方案。':''}</p>
 ${draft?'<p>正在修订云端草稿，保留草稿的病例编号。</p>':canRevise?'<label>保存方式'+sel('releaseMode',[['new','新增独立病例'],['revise','修订当前模板 · v'+esc(d.version)]],revise?'revise':'new','保存方式','wide')+'</label>':d?note('当前方案没有对应的最新模板，只能另存为独立病例。'):''}
 <div class="twocol"><label>病例编号<input id="releaseId" class="wide" maxlength="63" data-new-id="${esc(code)}" value="${esc(code)}"></label>
 <label>模板版本<input id="releaseVersion" class="wide" value="1.0.0" maxlength="20"></label></div>
 <div class="twocol"><label>专科<input id="releaseDept" class="wide" list="releaseDepartments" maxlength="80" value="${esc(draft?.dept||q.department)}"></label>
 <datalist id="releaseDepartments">${N.ordered.map(k=>'<option value="'+esc(k)+'"></option>').join('')}</datalist>
 <label>病例名称或教学诊断<input id="releaseDx" class="wide" maxlength="100" value="${esc(title)}"></label></div>
 ${owner?CaseGroups.releaseOptions(draft||d):''}
 <label>主诉<input id="releaseChief" class="wide" maxlength="200" value="${esc(chief)}"></label>
 <p>常规修订请保留原编号和默认递增版本。变更主版本、专科或考点标准后，需重新核对自动判读和打印内容。</p><label>修订说明（选填）<input id="releaseChange" class="wide" maxlength="300" value="${esc(draft?.change||'')}" placeholder="例如，补充活动耐力的追问条件"></label>
 <div class="ready-path"><small>共享库文件路径</small><code id="releasePath"></code></div>
 ${owner?'<p>下载署名版或保存云端草稿会将本次标准病例提交至主站。下载本地版不上传内容，也不带发布署名。</p>':''}
 <label class="check"><input type="checkbox" id="releaseConfirm">已核对病例事实、清单及自定义文字，仅含可以共享的模拟教学内容。</label>
 <div id="releaseError" role="alert"></div></div>`,
 btn('close','取消')+btn('downloadCase',owner?'下载本地版':'下载标准病例','download',owner?'':'primary')+tools,'publish-sheet');
 $('releaseId').dataset.newId=code;
 setReleaseMode(revise&&canRevise?'revise':'new');
 $('releaseId').oninput=$('releaseVersion').oninput=updateFileName;
}
function makeTeachingCase(q,custom,form){
 const draft=form.mode==='draft',base=draft&&form.saved?form.saved:S.definition(q),revision=form.mode==='revise'||draft;
 const existing=S.templates.get(form.id);
 if(draft){
  if(!base||base.id!==form.id)throw Error('云端草稿编号不一致，请重新打开草稿。');
  const current=published.cases.find(v=>v.id===form.id);
  if(current&&compareVersions(form.version,current.version)<=0)throw Error('共享模板已更新，请核对病例内容和版本号。')
 }else if(revision){
  if(!existing||!sameTemplate(base,existing)||q.unversioned)throw Error('当前模板已更新，打开最新版本后再修订。');
  if(!VER_OK.test(form.version)||compareVersions(form.version,existing.version)<=0)throw Error('请输入高于 '+existing.version+' 的版本号。')
 }else if(existing)throw Error('该编号已经存在。请更换编号，或选择修订当前模板。');
 const chosen=String(form.chief||'').trim();
 const entries=copyObj(q.entries),chiefKey=S.chiefId(q);
 if(!base&&!entries[chiefKey])entries[chiefKey]={exam:false,mode:'opening',row:9};
 if(q.chief&&chosen!==q.chief&&entries[chiefKey]){delete entries[chiefKey].value;delete entries[chiefKey].note}
 const alt=revision?base.chiefs.filter(c=>c!==q.chief&&c!==chosen):[];
 const chiefs=[chosen,...alt],openings=chiefs.map(c=>base?.openings[base.chiefs.indexOf(c)]||c);
 const changedTitle=!base||form.dx!==base.dx||form.dept!==base.dept;
 const items=copyObj(base?.items||[]);
 // Preserve facts and checklist settings, never copy a workspace or a transcript.
 const x={
  schema:CASE_SPEC,id:form.id,version:form.version,kind:q.kind,sort:revision?base.sort:10000,
  dept:form.dept,dx:form.dx,chiefs,openings,items,
  basis:changedTitle?'自编模拟教学病例，使用前请核对病例事实与评价标准。':base.basis,
  refs:changedTitle?[]:copyObj(base.refs),change:form.change||'',
  config:{title:changedTitle?form.dx:q.title,audience:q.audience,entries,custom:copyObj(custom)}
 };
 const group=Object.hasOwn(form,'catalogGroup')?form.catalogGroup:base?.catalogGroup;
 if(group)x.catalogGroup=copyObj(group);
 if(q.teaching)x.config.teaching=copyObj(q.teaching);
 if(q.lists?.length)x.config.lists=copyObj(q.lists);
 if(base?.reporter)x.reporter=base.reporter;
 if(!changedTitle&&base?.aliases)x.aliases=copyObj(base.aliases);
 if(hasProfile(q)){
  // A shared template gets constraints and disclosure settings, never the generated identity.
  x.profile=copyObj(base?.profile||defaultProfile);
  for(const {id} of profileItems(q))if(entries[id]){delete entries[id].value;delete entries[id].note}
 }
 delete entries['A02.05'];delete x.config.custom['A02.05'];
 validateCase(x);
 const candidate=S.createFromTemplate(x.id,chosen,x);
 S.patient(candidate);S.reference(candidate);
 return x
}
async function downloadCase(action='local'){
 const context=releaseContext,notice=$('releaseError');
 if(!notice||!context||context.busy)return;
 const controls=Array.from($('pop').querySelectorAll('.modalfoot button:not([data-a="close"])'));
 try{
  if(context.plan!==p())throw Error('当前方案已变更，请重新打开导出窗口。');
  if(!$('releaseConfirm').checked)throw Error('请先确认文件可以共享。');
  const get=id=>$(id).value.trim();
  const form={saved:context.draft,mode:context.draft?'draft':$('releaseMode')?.value||'new',id:get('releaseId'),version:get('releaseVersion'),dept:get('releaseDept'),dx:get('releaseDx'),chief:get('releaseChief'),change:get('releaseChange')};
  if(context.owner)form.catalogGroup=CaseGroups.releaseChoice(context.draft||def(),form.dept);
  let item=makeTeachingCase(p(),wk().custom,form);
  if(new Blob([JSON.stringify(item,null,2)]).size>2000000)throw Error('标准病例文件不能超过 2 MB。');
  if(action!=='local'){
   if(!context.owner||context.owner!==currentPublisher())throw Error('管理登录已变更，请重新打开导出窗口。');
   context.busy=true;
   for(const button of controls)button.disabled=true;
   if(action==='draft'){
    await adminUI.saveDraft(item);
    if($('releaseError')===notice){shut();inform('已保存云端草稿，尚未发布。')}
    return
   }
   if(action!=='signed')throw Error('无法识别此操作。');
   const issued=validateCase(await adminUI.issueCase(copyObj(item)));
   const {publisher,receipt,...content}=issued;
   if(!receipt||publisher!==context.owner||currentPublisher()!==publisher||!sameTemplate(content,item)){
    throw Error('病例内容或署名不一致，请重新核对。')
   }
   if($('releaseError')!==notice)return;
   item=issued
  }
  const file=caseFileName(item),body=JSON.stringify(item,null,2);
  if(new Blob([body]).size>2000000)throw Error('标准病例文件不能超过 2 MB。');
  download(file,body,'application/json');
  justExported=item;
  const credit=item.publisher?'本次署名　'+esc(publisherLabels[item.publisher]):'本地版 · 未署名';
  modal('已请求下载标准病例',`<h3>${credit}</h3><p>请核对下载文件。下载操作不会更改共享病例库。</p><div class="ready-path"><code>${esc(file)}</code></div><p>${item.publisher?'请保持署名文件的内容与文件名完整。':'本地版可导入本机。如需发布，请由维护者核对并署名。'}</p>`,
   btn('close','完成')+btn('previewExport','导入本机','file','primary'))
 }catch(e){
  if($('releaseError')===notice)notice.textContent=e.message;
  else inform(e.message)
 }finally{
  context.busy=false;
  for(const button of controls)button.disabled=false
 }
}
