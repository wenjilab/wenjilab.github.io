const bookmarks=new Set();
let caseDisplay='card';
// The initial editing buffer is not an authored case. Only surface real work.
function activeCatalogPlan(){
 return editingIds.includes(activeId)||localArchive.list().some(([id])=>id===activeId)
}
function currentBanner(){
 const d=def(),latest=d&&S.templates.get(d.id);
 const outdated=d&&(!latest||!sameTemplate(d,latest));
 if(!outdated)return '';
 return '<div class="catalog-version-note">'+icon('info')+'<span>保留的方案使用'+esc(versionText(p()))+'，新建时采用最新模板。</span>'+btn('phase','查看原方案','arrowRight','link','form')+'</div>'
}
// Use the active catalog, including departments introduced by local templates.
let generalLeaf='';
function browseRows(){
 const rows=[...S.templates.values()];
 if(typeCat==='已收藏')return rows.filter(c=>bookmarks.has(c.id));
 return typeCat==='全部'?rows:rows.filter(c=>N.surgery.placement(c).category===typeCat)
}
function departmentsInCategory(rows=browseRows()){
 const {general,branches,inGeneral,placement}=N.surgery;
 const available=new Set();
 for(const c of rows){
  const g=placement(c);
  if(inGeneral(c))available.add(general);
  if(g.category!=='外科'||!branches.includes(g.section))available.add(g.section)
 }
 const order=CaseGroups.directory(rows).ordered;
 if(available.has(general)&&!order.includes(general))order.unshift(general);
 return order.filter(s=>available.has(s))
}
function specialtyLabel(d){return N.surgery.label(d)}
function generalRow(rows=browseRows()){
 if(deptFilter!==N.surgery.general)return '';
 const {general,branches,placement,inGeneral,sharedGallbladder}=N.surgery;
 const shown=rows.filter(inGeneral),sections=new Set(shown.map(d=>sharedGallbladder(d)?general:placement(d).section));
 const tab=(v,label)=>'<button class="btn specialty-choice" '+act('surgicalLeaf',v)+' aria-pressed="'+(generalLeaf===v)+'" aria-controls="caselist">'+esc(label)+'</button>';
 return '<div class="surgical-branches" role="group" aria-label="基本外科分组">'+tab('','全部')+
  [general,...branches].filter(s=>sections.has(s)).map(s=>tab(s,s===general?'本组病例':s)).join('')+'</div>'
}
function specialtyRow(){
 const list=departmentsInCategory();
 if(!list.length)return '';
 const tab=d=>`<button class="btn specialty-choice" ${act('specialty',d)} aria-pressed="${d===deptFilter}" aria-controls="caselist" title="${esc(d||'全部')}">${esc(specialtyLabel(d)||'全部')}</button>`;
 return `<div class="specialty-row" role="group" aria-label="${esc(typeCat)} · 细分专科">
 ${tab('')}<div id="specialtyChoices">${list.map(tab).join('')}</div>
 <div class="specialty-arrows" hidden>${[-1,1].map(dir=>`<button class="iconbtn" ${act('shiftDepts',dir)} aria-controls="specialtyChoices" aria-label="${dir<0?'向左':'向右'}查看更多专科">${icon('chevron')}</button>`).join('')}</div></div><div id="generalBranches">${generalRow()}</div>`
}
let specialtyObserver;
function setupSpecialties(){
 specialtyObserver?.disconnect();
 const rail=document.querySelector('#specialtyChoices');
 if(!rail?.parentElement)return;
 const arrows=rail.nextElementSibling,prev=arrows.firstElementChild,next=arrows.lastElementChild;
 function limits(){
  prev.disabled=rail.scrollLeft<=1;
  next.disabled=rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-1;
  rail.classList.toggle('more-left',!prev.disabled);
  rail.classList.toggle('more-right',!next.disabled)
 }
 function fit(){
  // Measure against the full available width to avoid flicker when arrows appear or disappear.
  const available=rail.parentElement.clientWidth-rail.offsetLeft;
  arrows.hidden=rail.lastElementChild.offsetLeft+rail.lastElementChild.offsetWidth<=available+1;
  showSpecialty(rail);
  limits()
 }
 rail.addEventListener('scroll',limits,{passive:true});
 rail.addEventListener('focusin',e=>showSpecialty(rail,e.target));
 if(typeof ResizeObserver!=='undefined'){
  specialtyObserver=new ResizeObserver(fit);
  specialtyObserver.observe(rail.parentElement)
 }
 fit()
}
function showSpecialty(rail,button=rail.querySelector('[aria-pressed="true"]')){
 if(!button){rail.scrollLeft=0;return}
 const x=button.offsetLeft,right=x+button.offsetWidth;
 if(x<rail.scrollLeft+12)rail.scrollLeft=Math.max(0,x-12);
 else if(right>rail.scrollLeft+rail.clientWidth-12)rail.scrollLeft=right-rail.clientWidth+12
}
function shiftSpecialties(direction){
 const rail=$('specialtyChoices');
 rail.scrollBy({left:direction*Math.max(70,rail.clientWidth-58),behavior:window.matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})
}
function chooseSurgicalLeaf(leaf){
 if(deptFilter!==N.surgery.general||!['',N.surgery.general,...N.surgery.branches].includes(leaf))return;
 generalLeaf=leaf;
 $('dept').value=leaf||deptFilter;
 for(const b of document.querySelectorAll('[data-a="surgicalLeaf"]'))b.setAttribute('aria-pressed',String(b.dataset.v===leaf));
 $('caselist').innerHTML=caseCards()
}
function chooseSpecialty(d,fromSelect=false){
 const tree=CaseGroups.catalog();
 const {general,branches}=N.surgery;
 if(d&&!tree.ordered.includes(d)&&!(d===general&&departmentsInCategory().includes(d)))return;
 const sub=fromSelect&&branches.includes(d)&&tree.sections('外科').includes(d);
 // The existing cross-category selector can also jump directly into another group.
 if(d&&fromSelect&&(typeCat==='全部'||!departmentsInCategory().includes(d))){
  const parents=tree.cats.filter(c=>tree.sections(c).includes(d));
  typeCat=parents.length===1?parents[0]:'全部'
 }
 generalLeaf=sub?d:'';
 deptFilter=sub?general:d;
 if(fromSelect){
  draw();$('dept').focus?.({preventScroll:true});return
 }
 $('dept').value=d;
 $('generalBranches').innerHTML=generalRow();
 const rail=document.querySelector('#specialtyChoices');
 for(const b of document.querySelectorAll('[data-a="specialty"]'))b.setAttribute('aria-pressed',String(b.dataset.v===d));
 if(rail?.parentElement)showSpecialty(rail);
 $('caselist').innerHTML=caseCards()
}
function casesPage(){
 const tree=CaseGroups.catalog();
 return head('准备病例',activeCatalogPlan()?caseLine():'',btn('create','自建病历','plus')+btn('chartPaste','导入病历','clipboard','primary'))+
 currentBanner()+`<section class="catalog" aria-label="病例库">
 <div class="catalog-tools"><div class="catalog-title between wrap"><div class="row">${scanIllustration()}<h2>病例库</h2><span class="lib-stat">${N.ordered.length} 个专科 <i></i> ${S.templates.size} 个病例</span>${ib('catalogTools','病例库管理','settings')}</div>
 <div class="row wrap find-row">${search('caseSearch',caseQuery,'搜索专科、诊断、简称或主诉')}${sel('dept',[['','全部专科'],...tree.ordered.map(d=>[d,N.surgery.branches.includes(d)&&tree.sections('外科').includes(d)?'基本外科 / '+d:specialtyLabel(d)])],generalLeaf&&deptFilter===N.surgery.general?generalLeaf:deptFilter,'专科筛选')}
 <div class="view-control" role="group" aria-label="排列方式">${[['card','grid','卡片视图'],['list','lineList','列表视图']].map(([k,i,n])=>`<button class="iconbtn" aria-pressed="${caseDisplay===k}" title="${n}" aria-label="${n}" ${act('caseDisplay',k)}>${icon(i)}</button>`).join('')}</div></div></div>
 <div id="libraryNotice" role="status">${libraryNotice()}</div><div class="catalog-filter"><div class="tabs" role="group" aria-label="专科大类">${['全部',...tree.cats,'已收藏'].map(k=>`<button class="btn ${typeCat===k?'active':''}" ${act('category',k)} aria-pressed="${typeCat===k}">${k==='已收藏'?icon('star'):''}${esc(k)}${k==='已收藏'?'<span id="bookmark-count">'+bookmarks.size+'</span>':''}</button>`).join('')}</div></div>
 <div id="specialtyFilter">${specialtyRow()}</div></div>
 <div id="caselist" aria-label="病例列表">${caseCards()}</div></section>`
}
function visibleCases(){
 return N.ranked(N.ordered.flatMap(d=>N.byDept.get(d).filter(v=>{
  if(deptFilter===N.surgery.general){
   if(!N.surgery.inGeneral(v))return false;
   if(generalLeaf&&(N.surgery.sharedGallbladder(v)?N.surgery.general:N.surgery.placement(v).section)!==generalLeaf)return false
  }else if(deptFilter&&(v.catalogGroup?.section||d)!==deptFilter)return false;
  if(typeCat==='全部')return true;
  if(typeCat==='已收藏')return bookmarks.has(v.id);
  return v.catalogGroup?v.catalogGroup.category===typeCat:N.groups.find(t=>t[0]===typeCat)?.[1].includes(d)
 })),caseQuery)
}
function caseCards(){
 const list=visibleCases(),hasPlan=activeCatalogPlan();
 // Mark literal search terms only. A phonetic or alias match is not a correction to the diagnosis.
 const terms=caseQuery.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean).slice(0,5);
 function highlight(text){
  const raw=String(text),folded=raw.toLowerCase();
  if(!terms.length||folded.length!==raw.length)return esc(raw);
  let out='',from=0;
  while(from<raw.length){
   const match=terms.map(word=>[folded.indexOf(word,from),word]).filter(([at])=>at>=0).sort((a,b)=>a[0]-b[0]||b[1].length-a[1].length)[0];
   if(!match)break;
   const [at,word]=match;
   out+=esc(raw.slice(from,at))+'<mark>'+esc(raw.slice(at,at+word.length))+'</mark>';
   from=at+word.length
  }
  return out+esc(raw.slice(from))
 }
 if(!list.length){
  const none=typeCat==='已收藏'&&!bookmarks.size;
  return '<div class="panel" role="status">'+empty(none?'还没有收藏病例':'未找到匹配的病例',none?'点击病例旁的星标，即可在这里快速找到。':'可更换关键词，或清除筛选条件后再试。',btn('resetCases',none?'浏览全部病例':'清除筛选','grid','soft'))+'</div>'
 }
 let heading=caseQuery.trim()||deptFilter||typeCat!=='全部'?`<div class="match-line row" role="status">找到 <b>${list.length}</b> 个病例${caseQuery.trim()?'，按相关性排序':''} ${btn('resetCases','清除筛选','x','link')}</div>`:'';
 return heading+'<div class="case-grid '+(caseDisplay==='list'?'as-list':'')+'">'+list.map(v=>{
  const selected=hasPlan&&sameTemplate(def(),v),star=bookmarks.has(v.id),name=star?'取消收藏':'收藏病例',g=N.groups.findIndex(k=>k[1].includes(v.dept));
  const current=selected?p().chief:matchingSpace(v)?.[1].p.chief;
  const chief=v.chiefs.find(c=>terms.some(word=>c.toLowerCase().includes(word)))||current||v.chiefs[0];
  return `<article class="case-item${selected?' selected':''}">
  <button class="case-main" title="${esc(v.dx)} · 模板 v${esc(v.version)}" ${act('setup',v.id)}>
   <span class="dept-chip"><span class="med-icon c${g}">${specialtyIcon(v.dept)}</span><span class="case-byline"><span class="dept-name" title="${esc(v.dept)}">${highlight(N.surgery.sectionName(v))}</span>${publisherCredit(v)}</span>${localCases.has(v.id)?'<span class="is-active">本地模板</span>':''}${selected?'<span class="is-active">当前</span>':''}</span>
   <strong>${highlight(v.dx)}</strong>
   <span class="case-chief" title="${esc(teachingChief(v,chief))}">${icon('speech')}<span>${highlight(teachingChief(v,chief))}</span></span><span class="case-arrow">${icon('chevron')}</span>
  </button>
  <button class="bookmark iconbtn" ${act('bookmark',v.id)} title="${name}" aria-label="${name} ${esc(v.dx)}" aria-pressed="${star}">${icon('star')}</button></article>`
 }).join('')+'</div>';
}
document.addEventListener('keydown',event=>{
 if(event.isComposing||event.keyCode===229||event.defaultPrevented||event.altKey||event.metaKey||event.ctrlKey||$('pop').open)return;
 const id=event.target.id;
 if((id!=='caseSearch'&&id!=='formSearch')||!['Enter','ArrowDown'].includes(event.key))return;
 const matches=document.querySelectorAll(id==='caseSearch'?'#caselist .case-main':'#questions .namebtn');
 if(!matches.length)return;
 event.preventDefault();
 if(event.key==='Enter'&&matches.length===1)matches[0].click();
 else matches[0].focus()
});
function changeBookmark(id){
 if(!S.templates.has(id))return;
 const remove=bookmarks.has(id);
 if(remove)bookmarks.delete(id);else bookmarks.add(id);
 $('bookmark-count').textContent=bookmarks.size;
 if(typeCat==='已收藏'){
  if(deptFilter&&!departmentsInCategory().includes(deptFilter)){deptFilter='';$('dept').value=''}
  if(deptFilter===N.surgery.general&&generalLeaf&&!visibleCases().length){generalLeaf='';$('dept').value=deptFilter}
  $('specialtyFilter').innerHTML=specialtyRow();setupSpecialties()
 }
 $('caselist').innerHTML=caseCards();
 const item=[...document.querySelectorAll('[data-a="bookmark"]')].find(el=>el.dataset.v===id);
 if(item)item.focus({preventScroll:true});
 else if(typeCat==='已收藏')document.querySelector('#caselist .bookmark, #caselist [data-a="resetCases"]')?.focus({preventScroll:true});
 localArchive.capture();inform(remove?'已取消收藏':'已加入收藏')
}

function setup(id){
 const d=S.templates.get(id),existing=matchingSpace(d);
 const old=existing&&(editingIds.includes(existing[0])||localArchive.list().some(([key])=>key===existing[0]))?existing[1]:null;
 const is=old?.p.chief||d.chiefs[0];
 const group=N.groups.findIndex(k=>k[1].includes(d.dept));
 modal('选择主诉',`<div class="chief-heading"><span class="med-icon c${group}">${specialtyIcon(d.dept)}</span>
 <div><div class="dept-chip">${esc(N.surgery.sectionName(d))} <span class="case-version">v${esc(d.version)}</span>${publisherCredit(d)}</div><h3>${esc(d.dx)}</h3></div></div>
 <div class="chief-choices" role="radiogroup" aria-label="主诉及模拟开场白">
 ${d.chiefs.map((c,j)=>`<label class="option"><input type="radio" name="chief" value="${j}" ${c===is?'checked':''}><span>${esc(teachingChief(d,c))}<small>${d.reporter==='family'?'家属':'患者'}主诉示例　“${esc(teachingOpening(d,c))}”</small></span></label>`).join('')}
 <div class="chief-custom"><label class="option"><input type="radio" name="chief" value="other" ${!d.chiefs.includes(is)?'checked':''}>自拟主诉</label><input id="otherChief" aria-label="自拟主诉内容" maxlength="200" placeholder="主要症状与持续时间" value="${esc(!d.chiefs.includes(is)?is:'')}"></div>
 </div>
 ${old?'<p class="chief-tip">'+icon('info')+'保留当前主诉可继续编辑，更换主诉将新建独立方案。</p>':''}
 ${d.profile?'<p class="chief-disclaimer">一般资料随机生成。模拟病史和检查结果请在教学前复核。</p>':''}
 <details><summary>病例依据与原始出处 <span>（${d.refs.length}）</span></summary>
 ${d.change?'<p>本版修订　'+esc(d.change)+'</p>':''}<p>${esc(d.basis)}</p>${d.refs.map(r=>`<p><a target="_blank" rel="noopener noreferrer" href="${esc(r[2])}">${esc(r[0]+' · '+r[1])}</a></p>`).join('')}</details>`,btn('close','取消')+(old&&d.profile?btn('adoptFresh','新建同病种病例','plus','',id):'')+btn('adopt','核对一般信息','user','primary',id),'chief-picker')
}
function configure(){
 modal('病例设置',`${publisherCredit(def())}<label>方案名称<input class="wide" maxlength="100" id="planTitle" value="${esc(p().title)}"></label><label>教学对象${sel('audience',[['本科护生','本科护生'],['规培护士','规培护士']],p().audience,'教学对象','wide')}</label>${def()?`<label>本次主诉<input class="wide" maxlength="200" id="planChief" value="${esc(p().chief)}"></label>`:`<label>专科<input class="wide" maxlength="80" id="planDept" value="${esc(p().department)}"></label>`}${def()?note('教学诊断为'+esc(def().dx)+'。可在病例选择页更换病例。'):''}`,btn('nav','切换病例','swap','','cases')+btn('commitSettings','保存设置','check','primary'))
}
function checklistItem(c){return !Object.hasOwn(profileFields,c.code)}
function formPage(){
 const entries=S.active(p()).filter(checklistItem);
 const m={assessed:entries.filter(c=>c.exam).length,missing:entries.filter(c=>c.mode!=='closed'&&!c.value).length};
 const oral=entries.filter(c=>c.exam&&c.source!=='document'&&c.mode!=='closed').length;
 const filters=[['exam','已选考点','已选'],['rec','病例推荐','推荐'],['all','全部条目','全部'],['active','含背景资料','含背景'],['missing','待补资料','待补']];
 const importedChief=!p().chief&&p().entries['B01.01']?.value;
 const chief=teachingChief(def(),p().chief)||importedChief;
 return head('问诊清单',caseLine(),btn('preview','导出清单','clipboard')+btn('nav','生成病历','arrowRight','primary wj-next','record'))+
 `<section class="panel case-summary q-context">
 <div class="q-overview">
 <div class="q-chief"><span>${chief?'主诉':'教学对象'}</span><strong>${esc(chief||p().audience)}</strong>${importedChief?ib('edit','编辑主诉','pen','B01.01'):ib('settings','编辑病例设置','pen')}</div>
 <div class="row wrap summary-measures"><span>已选考点 <b>${m.assessed}</b></span><span>开放问诊 <b>${oral}</b></span>${m.missing?'<span class="needs-data" title="包括背景资料">待补资料 <b>'+m.missing+'</b></span>':''}${btn('preset','考点预选','settings','link')}</div>
 </div> ${p().lists?.length?'<div class="row wrap">'+p().lists.map(l=>'<span class="tag">'+esc(l.name)+' · v'+esc(l.version)+'</span>').join('')+'</div>':''}
 ${scenario.strip()}
 </section>
 <section class="panel formtable author-table q-checklist">
 <div class="between wrap toolbar q-filters">
 <div class="tabs" role="group" aria-label="筛选范围">${filters.map(([key,label,short])=>'<button class="btn '+(scope===key?'active':'')+'" '+act('scope',key)+' aria-label="'+label+'" aria-pressed="'+(scope===key)+'" title="'+label+'"><span>'+label+'</span><span>'+short+'</span></button>').join('')}</div>
 <div class="row">${sel('section',[['','全部章节'],...objectList(CATALOG.groups)],section,'清单章节')}${search('formSearch',formQuery,'搜索项目或编号')}</div></div>
 <div id="questions">${questionTable()}</div></section>
 <div class="between wrap sub question-help"><span>病历只收录已勾选的开放项目。未勾选的开放内容仍可作患者背景，设为“不开放”可移除。</span>${btn('nav','生成病历','arrowRight','primary wj-next','record')}</div>`
}
function disclosureChoice(c){
 if(p().teaching?.mode==='practice'&&c.source===S.speaker(p())&&!c.code.startsWith('A')){
  const label=c.id===S.chiefId(p())?'开场主诉':c.exam?'可引导':'问及时说';
  return sel('practiceOpen_'+c.id,[['no','本例不开放'],['yes',label]],c.mode==='closed'?'no':'yes','练习披露 · '+c.name,'smallsel')
 }
 return sel('mode_'+c.id,modesFor(c).map(([k,s])=>[k,isGiven(p(),c)&&k===c.mode?'直接给出':s]),c.mode,'披露时机 · '+c.name,'smallsel')
}
function questionTable(){
 const all=units().filter(checklistItem),recommended=S.recommended(p()),query=formQuery.trim().toLowerCase();
 let list=all.filter(c=>(scope==='all'||(scope==='active'&&(c.mode!=='closed'||c.exam))||(scope==='exam'&&c.exam)||(scope==='rec'&&recommended.includes(c.id))||(scope==='missing'&&c.mode!=='closed'&&!c.value))&&(!section||c.code.startsWith(section))&&(!query||[rowName(c),c.name,c.code,c.value,CATALOG.parents[c.code.slice(0,3)]?.name,CATALOG.groups[c.code[0]]].join(' ').toLowerCase().includes(query)));
 const max=Math.max(1,Math.ceil(list.length/20));pageRows=Math.min(pageRows,max-1);
 if(!list.length)return empty('当前条件没有条目','可切换至全部条目，按章节或名称添加考点。',btn('resetQ','查看全部条目'));
 const data=list.slice(pageRows*20,pageRows*20+20);
 return `<div class="scroll"><table aria-label="问诊清单条目"><thead><tr><th>考查</th><th>问诊项目</th><th>病例事实</th><th>资料来源</th><th>披露时机</th><th>病历栏目</th><th aria-label="编辑"></th></tr></thead><tbody>${data.map(c=>`<tr>
 <td><input type="checkbox" aria-label="考查${esc(c.name)}" data-exam="${esc(c.id)}" ${c.exam?'checked':''}></td>
 <td><button class="namebtn"${act('edit',c.id)}>${esc(rowName(c))}<small>${esc(c.code)} · ${esc(CATALOG.parents[c.code.slice(0,3)]?.name)}</small></button></td>
 <td class="long"><button class="cell" title="${esc(c.value||'待填写')}"${act('edit',c.id)}>${c.value?esc(c.value):'<span class="gold">待填写</span>'}</button></td>
 <td><span class="q-source src-${c.source}">${esc(isGiven(p(),c)?'登记资料':S.sources[c.source])}</span></td>
 <td>${disclosureChoice(c)}</td>
 <td class="q-section">${esc(S.rowText(c))}</td><td>${ib('edit','编辑'+rowName(c),'pen',c.id)}</td></tr>`).join('')}</tbody></table></div>
 <div class="between toolbar wrap q-pages"><span class="muted">共 ${list.length} 项 · 第 ${pageRows+1} / ${max} 页</span><div class="row">${btn('addRows','勾选本页','','soft')}${pageRows>0?btn('prevRows','上一页'):''}${pageRows<max-1?btn('nextRows','下一页'):''}</div></div>`
}
function editField(id){
 const c=S.state(p(),id),v=wk().custom[id]||{},base=CATALOG.parents[c.code.slice(0,3)],locked=c.item.source==='document';
 const field=(key,title,value,pl='',n=2)=>`<label for="e_${key}">${title}<textarea rows="${n}" id="e_${key}" placeholder="${pl}" maxlength="2000">${esc(value)}</textarea></label>`;
 modal('编辑问诊项目',`${publisherCredit(def())}<div class="between q-field-id"><span>${esc(c.code+'　'+base.name)}</span><label class="check"><input id="e_exam" type="checkbox" ${c.exam?'checked':''}>设为考点</label></div>
 <label>项目名称<input class="wide" id="e_name" value="${esc(rowName(c))}" maxlength="90"></label>
 ${field('value','病例事实或角色可答内容',c.value,'资料缺失时请留空',3)}
 <div class="q-source-grid"><div><label for="e_source">资料来源</label>${sel('e_source',locked?[[c.source,S.sources[c.source]]]:objectList(S.sources),c.source,'来源','wide')}</div>
 <div><label for="e_mode">${p().teaching?.mode==='practice'&&!locked?'考试披露时机（关闭对两种模式均生效）':'披露时机'}</label><span id="editModes">${sel('e_mode',modesFor(c),c.mode,'披露时机','wide')}</span></div></div>
 ${field('ask','建议问法或核对内容',v.ask??hints[id]??'', '可填写多种同义问法')}
 ${field('minimum','最低信息要求',c.minimum,'判断资料是否充分的依据')}
 <details ${c.mode==='follow'||c.when||c.cue?'open':''}><summary>追问条件与提示线索</summary>
 ${field('when','触发追问的条件',c.when||c.trial?.trigger||'')}
 ${field('cue','练习时提供的线索',c.cue,'用一句生活化的表述，留出一个细节让学生追问')}</details>
 <details><summary>病历填写方式 <small>${esc(S.rowText(c))}</small></summary>
 <label for="e_row">病历栏目</label>${sel('e_row',CATALOG.forms.map(v=>[v.id,v.title]),c.row,'病历栏目','wide')}
 ${field('note','参考病历表述',c.note,'留空时引用病例事实原文')}</details>
 <details><summary>母表范围与判读说明</summary><p>${esc(base.range)}</p>${base.judgments.map(x=>'<p>'+esc(x)+'</p>').join('')}</details>`,btn('close','取消')+btn('saveField','保存条目','check','primary',id),'drawer q-field')
}
function saveField(id){
 const mode=$('e_mode').value,source=$('e_source').value,k=x=>$('e_'+x).value.trim();
 if(!k('name')){ $('e_name').focus(); $('e_name').placeholder='请填写显示名称';return }
 let patch={source,mode,exam:$('e_exam').checked,row:Number(k('row'))};
 for(const k1 of ['value','note','when','cue','minimum'])patch[k1]=k(k1);
 if(patch.value!==S.state(p(),id).value&&patch.note===S.state(p(),id).note)patch.note='';
 S.write(p(),id,patch);wk().custom[id]={name:k('name'),ask:k('ask')};
 wk().sessions.forEach(s=>delete s.manual[id]);shut();draw();inform('条目已保存，相关复核已重置，结果已重算')
}
function preset(){
 modal('预选考点与披露方式',`${publisherCredit(def())}<h3>考点配置</h3><p>恢复配置会重置清单条目和复核结果，保留一般信息及已导入的问诊文本。可先在“方案与文件”中导出备份。</p><div class="row wrap">${p().kind==='copd'?btn('restore','17 项试审清单','','','trial'):''}${def()?btn('restore','病例原预选','','','template'):''}${btn('restore','取消清单考查','','','empty')}</div><hr><h3>病例难度与问诊模式</h3><p>练习模式可预览生活线索与示范问句。考试模式可选容易、中等、较难，逐项微调披露时机。</p>${btn('difficulty','设置难度与模式','sliders','soft')}`)
}
function preview(){
 const items=S.active(p()).filter(c=>c.exam&&checklistItem(c));
 modal('清单预览与导出',`<h2>${esc(stageLabel())}</h2><p>${esc([displayChief(p()),p().audience,items.length+' 项考点',publisherLabel(def())].filter(Boolean).join(' · '))}</p>${items.map((c,i)=>`<div class="previewitem"><b>${i+1}. ${esc(rowName(c))}</b> ${chip('document',S.sources[c.source])}<p>${esc(wk().custom[c.id]?.ask??hints[c.id]??c.minimum??'')}</p><div class="answer">采集内容</div></div>`).join('')||'尚未选择考点。'}`,btn('formCSV','导出清单','download')+btn('newCaseFile','导出标准病例','file')+btn('print','打印清单','print','primary'),'printsheet')
}
function formCSV(){
 csv(stageLabel()+'_问诊清单',[['编号','细项ID','显示名称','建议问法或核对内容','来源','披露时机','最低信息要求','触发条件','病历栏目','病例事实'],...S.deliveryItems(p()).filter(c=>c.exam&&checklistItem(c)).map(c=>[c.code,c.id,rowName(c),wk().custom[c.id]?.ask??hints[c.id],S.sources[c.source],S.modes[c.mode],c.minimum,c.when||c.trial?.trigger,S.rowText(c),c.value])])
}
