const bookmarks=new Set();
let caseDisplay='card';
function currentBanner(){
 const active=def(),department=p().department||'自建病例';
 const label=active&&p().title===active.dx+' · 护理评估'?active.dx:p().title;
 return `<section class="current-banner plan-strip" aria-label="当前方案">
 ${scanIllustration()}
 <div class="strip-info">
 <div class="strip-title"><span>${wk().demo?'独立示例':'当前方案'}</span><h2>${esc(label)}</h2><small>${esc(versionText(p()))}</small></div>
 <p><span>${esc(department)}</span><span>${p().chief?'主诉　'+esc(p().chief):'已选 '+S.metrics(p()).assessed+' 个考点'}</span></p>
 </div>
 <div class="row strip-actions">${btn('plans','切换方案','swap','switch-plan')}${btn('phase','进入问诊清单','arrowRight','enter-plan','form')}</div>
 </section>`
}
// Use the active catalog, including departments introduced by local templates.
function departmentsInCategory(){
 if(typeCat==='全部')return N.ordered;
 if(typeCat==='已收藏')return N.ordered.filter(d=>N.byDept.get(d).some(v=>bookmarks.has(v.id)));
 return N.groups.find(([name])=>name===typeCat)?.[1]||[]
}
// Aliases are for display only. Imported templates and saved cases keep their canonical department IDs.
function specialtyLabel(d){
 return d==='普通外科'&&!N.byDept.has('基本外科')?'基本外科':d
}
function specialtyRow(){
 const list=departmentsInCategory();
 if(!list.length)return '';
 const tab=d=>`<button class="btn specialty-choice" ${act('specialty',d)} aria-pressed="${d===deptFilter}" aria-controls="caselist" title="${esc(d||'全部')}">${esc(specialtyLabel(d)||'全部')}</button>`;
 return `<div class="specialty-row" role="group" aria-label="${esc(typeCat)} · 细分专科">
 ${tab('')}<div id="specialtyChoices">${list.map(tab).join('')}</div>
 <div class="specialty-arrows" hidden>${[-1,1].map(dir=>`<button class="iconbtn" ${act('shiftDepts',dir)} aria-controls="specialtyChoices" aria-label="${dir<0?'向左':'向右'}查看更多专科">${icon('chevron')}</button>`).join('')}</div></div>`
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
function chooseSpecialty(d,fromSelect=false){
 if(d&&!N.byDept.has(d))return;
 // The existing cross-category selector can also jump directly into another group.
 if(d&&fromSelect&&(typeCat==='全部'||!departmentsInCategory().includes(d))){
  typeCat=N.groups.find(([,ds])=>ds.includes(d))?.[0]||'全部'
 }
 deptFilter=d;
 if(fromSelect){
  draw();$('dept').focus?.({preventScroll:true});return
 }
 $('dept').value=d;
 const rail=document.querySelector('#specialtyChoices');
 for(const b of document.querySelectorAll('[data-a="specialty"]'))b.setAttribute('aria-pressed',String(b.dataset.v===d));
 if(rail?.parentElement)showSpecialty(rail);
 $('caselist').innerHTML=caseCards()
}
function casesPage(){
 return head('病例选择','',btn('catalogTools','病例库管理','grid')+btn('load','打开方案','folder')+btn('create','自建病例','plus','primary'))+
 currentBanner()+`<section class="catalog" aria-label="病例库">
 <div class="catalog-title between wrap"><div class="row"><h2>病例库</h2><span class="lib-stat">${N.ordered.length} 个专科 <i></i> ${S.templates.size} 个病例 <i></i> ${CATALOG.cases.flatMap(c=>c.chiefs).length} 个主诉</span></div>
 <div class="row wrap find-row">${search('caseSearch',caseQuery,'搜索专科、诊断、简称或主诉')}${sel('dept',[['','全部专科'],...N.ordered.map(d=>[d,specialtyLabel(d)])],deptFilter,'专科筛选')}
 <div class="view-control" role="group" aria-label="排列方式">${[['card','grid','卡片视图'],['list','lineList','列表视图']].map(([k,i,n])=>`<button class="iconbtn" aria-pressed="${caseDisplay===k}" title="${n}" aria-label="${n}" ${act('caseDisplay',k)}>${icon(i)}</button>`).join('')}</div></div></div>
 <div id="libraryNotice" role="status">${libraryNotice()}</div><div class="catalog-filter"><div class="tabs" role="group" aria-label="专科大类">${['全部',...N.groups.map(x=>x[0]),'已收藏'].map(k=>`<button class="btn ${typeCat===k?'active':''}" ${act('category',k)} aria-pressed="${typeCat===k}">${k==='已收藏'?icon('star'):''}${k}${k==='已收藏'?'<span id="bookmark-count">'+bookmarks.size+'</span>':''}</button>`).join('')}</div></div>
 <div id="specialtyFilter">${specialtyRow()}</div>
 <div id="caselist" aria-label="病例列表">${caseCards()}</div></section>`
}
function visibleCases(){
 return N.ranked(N.ordered.flatMap(d=>N.byDept.get(d).filter(v=>
 (!deptFilter||d===deptFilter)&&(typeCat==='全部'||(typeCat==='已收藏'?bookmarks.has(v.id):N.groups.find(t=>t[0]===typeCat)?.[1].includes(d)))
 )),caseQuery)
}
function caseCards(){
 const list=visibleCases();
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
  const selected=sameTemplate(def(),v),star=bookmarks.has(v.id),name=star?'取消收藏':'收藏病例',g=N.groups.findIndex(k=>k[1].includes(v.dept));
  const current=selected?p().chief:matchingSpace(v)?.[1].p.chief;
  const chief=v.chiefs.find(c=>terms.some(word=>c.toLowerCase().includes(word)))||current||v.chiefs[0];
  return `<article class="case-item${selected?' selected':''}">
  <button class="case-main" ${act('setup',v.id)}>
   <span class="dept-chip"><span class="med-icon c${g}">${specialtyIcon(v.dept)}</span><span class="dept-name" title="${esc(v.dept)}">${highlight(specialtyLabel(v.dept))}</span>${localCases.has(v.id)?'<span class="is-active">本地模板</span>':v.version!=='1.0.0'?'<span class="case-version">v'+esc(v.version)+'</span>':''}${selected?'<span class="is-active">当前</span>':''}</span>
   <strong>${highlight(v.dx)}</strong>
   <span class="case-chief" title="${esc(chief)}">${icon('speech')}<span>${highlight(chief)}</span></span><span class="case-arrow">${icon('chevron')}</span>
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
  $('specialtyFilter').innerHTML=specialtyRow();setupSpecialties()
 }
 $('caselist').innerHTML=caseCards();
 const item=[...document.querySelectorAll('[data-a="bookmark"]')].find(el=>el.dataset.v===id);
 if(item)item.focus({preventScroll:true});
 else if(typeCat==='已收藏')document.querySelector('#caselist .bookmark, #caselist [data-a="resetCases"]')?.focus({preventScroll:true});
 localArchive.capture();inform(remove?'已取消收藏':'已加入收藏')
}

function setup(id){
 const d=S.templates.get(id),old=matchingSpace(d)?.[1],is=old?.p.chief||d.chiefs[0];
 const group=N.groups.findIndex(k=>k[1].includes(d.dept));
 modal('选择主诉',`<div class="chief-heading"><span class="med-icon c${group}">${specialtyIcon(d.dept)}</span>
 <div><div class="dept-chip">${esc(d.dept)} <span class="case-version">v${esc(d.version)}</span></div><h3>${esc(d.dx)}</h3></div></div>
 <div class="chief-choices" role="radiogroup" aria-label="主诉及模拟开场白">
 ${d.chiefs.map((c,j)=>`<label class="option"><input type="radio" name="chief" value="${j}" ${c===is?'checked':''}><span>${esc(c)}<small>${d.reporter==='family'?'家属':'患者'}开场　“${esc(d.openings[j])}”</small></span></label>`).join('')}
 <div class="chief-custom"><label class="option"><input type="radio" name="chief" value="other" ${!d.chiefs.includes(is)?'checked':''}>自拟主诉</label><input id="otherChief" aria-label="自拟主诉内容" maxlength="200" placeholder="主要症状与持续时间" value="${esc(!d.chiefs.includes(is)?is:'')}"></div>
 </div>
 ${old?'<p class="chief-tip">'+icon('info')+'保留当前主诉可继续编辑，更换主诉将新建独立方案。</p>':''}
 ${d.profile?'<p class="chief-disclaimer">新建时随机生成患者一般资料。病史及检查结果为教学模拟，使用前请按专科要求复核。</p>':''}
 <details><summary>病例依据与原始出处 <span>（${d.refs.length}）</span></summary>
 ${d.change?'<p>本版修订　'+esc(d.change)+'</p>':''}<p>${esc(d.basis)}</p>${d.refs.map(r=>`<p><a target="_blank" rel="noopener noreferrer" href="${esc(r[2])}">${esc(r[0]+' · '+r[1])}</a></p>`).join('')}</details>`,btn('close','取消')+(old&&d.profile?btn('adoptFresh','新建同病种病例','plus','',id):'')+btn('adopt','配置问诊清单','clipboard','primary',id),'chief-picker')
}
function configure(){
 modal('病例设置',`<label>方案名称<input class="wide" maxlength="100" id="planTitle" value="${esc(p().title)}"></label><label>教学对象${sel('audience',[['本科护生','本科护生'],['规培护士','规培护士']],p().audience,'教学对象','wide')}</label>${def()?`<label>本次主诉<input class="wide" maxlength="200" id="planChief" value="${esc(p().chief)}"></label>`:`<label>专科<input class="wide" maxlength="80" id="planDept" value="${esc(p().department)}"></label>`}${def()?note('教学诊断为'+esc(def().dx)+'。可在病例选择页更换病例。'):''}`,btn('nav','切换病例','swap','','cases')+btn('commitSettings','保存设置','check','primary'))
}
function formPage(){
 const m=S.metrics(p()),oral=S.active(p()).filter(c=>c.exam&&c.source!=='document'&&c.mode!=='closed').length;
 return head('问诊清单',caseLine(),btn('preset','预选与披露','settings')+btn('preview','预览清单','file')+btn('formCSV','导出清单','download')+btn('newCaseFile','导出标准病例','file')+btn('nav','生成提示词','pages','primary','docs'))+
 `<section class="panel case-summary between wrap">
 <div class="summary-heading"><h3>${esc(def()?.dx||p().title)}</h3><div>${p().chief?'<span>主诉</span>'+esc(p().chief):esc(p().department)}${btn('settings','编辑','pen','link')}</div></div>
 <div class="row wrap summary-measures"><span>已选考点 <b>${m.assessed}</b></span><span>开放问诊 <b>${oral}</b></span>${m.missing?'<span class="needs-data" title="包括背景资料">待补资料 <b>'+m.missing+'</b></span>':''}</div>
 </section>
 ${profilePanel()}
 <section class="panel formtable author-table"><div class="between wrap toolbar">${tabs([['exam','已选考点'],['rec','病例推荐'],['all','全部条目'],['active','含背景资料'],['missing','待补资料'] ],scope,'scope')}
 <div class="row wrap">${sel('section',[['','全部章节'],...objectList(CATALOG.groups)],section,'清单章节')}${search('formSearch',formQuery,'搜索项目或编号')}</div></div>
 <div id="questions">${questionTable()}</div></section>
 <div class="between wrap sub question-help"><span>母表含 87 个主条目、395 个细项。取消勾选后仍可作为背景资料。若需完全移除，请同时选择“本例不开放”。</span>${btn('nav','查看病历与提示词','pages','primary','docs')}</div>`
}
function questionTable(){
 const all=units(),recommended=S.recommended(p()),query=formQuery.trim().toLowerCase();
 let list=all.filter(c=>(scope==='all'||(scope==='active'&&(c.mode!=='closed'||c.exam))||(scope==='exam'&&c.exam)||(scope==='rec'&&recommended.includes(c.id))||(scope==='missing'&&c.mode!=='closed'&&!c.value))&&(!section||c.code.startsWith(section))&&(!query||[rowName(c),c.name,c.code,c.value,CATALOG.parents[c.code.slice(0,3)]?.name,CATALOG.groups[c.code[0]]].join(' ').toLowerCase().includes(query)));
 const max=Math.max(1,Math.ceil(list.length/20));pageRows=Math.min(pageRows,max-1);
 if(!list.length)return empty('当前条件没有条目','可切换至全部条目，按章节或名称添加考点。',btn('resetQ','查看全部条目'));
 const data=list.slice(pageRows*20,pageRows*20+20);
 return `<div class="scroll"><table aria-label="问诊清单条目"><thead><tr><th>考查</th><th>问诊项目</th><th>资料来源</th><th>披露时机</th><th>病例事实</th><th>病历栏目</th><th></th></tr></thead><tbody>${data.map(c=>`<tr>
 <td><input type="checkbox" aria-label="考查${esc(c.name)}" data-exam="${esc(c.id)}" ${c.exam?'checked':''}></td><td><button class="namebtn"${act('edit',c.id)}>${esc(rowName(c))}<small>${esc(c.code)} · ${esc(CATALOG.parents[c.code.slice(0,3)]?.name)}</small></button></td>
 <td><span class="q-source src-${c.source}">${esc(S.sources[c.source])}</span></td><td>${sel('mode_'+c.id,modesFor(c),c.mode,'披露时机 · '+c.name,'smallsel')}</td>
 <td class="long"><button class="cell" title="${esc(c.value||'待填写')}"${act('edit',c.id)}>${c.value?esc(c.value):'<span class="gold">待填写</span>'}</button></td>
 <td class="q-section">${esc(S.rowText(c))}</td><td>${ib('edit','设置问法和判定要求','pen',c.id)}</td></tr>`).join('')}</tbody></table></div>
 <div class="between toolbar wrap"><span class="muted">共 ${list.length} 项 · 第 ${pageRows+1} / ${max} 页</span><div class="row">${btn('addRows','勾选本页','','soft')}${pageRows>0?btn('prevRows','上一页'):''}${pageRows<max-1?btn('nextRows','下一页'):''}</div></div>`
}
function editField(id){
 const c=S.state(p(),id),v=wk().custom[id]||{},base=CATALOG.parents[c.code.slice(0,3)],locked=c.item.source==='document';
 const field=(key,title,value,pl='',n=2)=>`<label>${title}<textarea rows="${n}" id="e_${key}" placeholder="${pl}" maxlength="2000">${esc(value)}</textarea></label>`;
 modal('编辑清单条目',`<div class="between"><span class="faint">${esc(c.code+'　'+base.name)}</span><label class="check"><input id="e_exam" type="checkbox" ${c.exam?'checked':''}>设为考点</label></div><label>清单显示名称<input class="wide" id="e_name" value="${esc(rowName(c))}" maxlength="90"></label>
 ${field('ask','建议问法或核对内容',v.ask??hints[id]??'', '可保留多种同义问法')}
 <div class="twocol"><label>信息来源${sel('e_source',locked?[[c.source,S.sources[c.source]]]:objectList(S.sources),c.source,'来源','wide')}</label><label>披露时机<span id="editModes">${sel('e_mode',modesFor(c),c.mode,'披露时机','wide')}</span></label></div>
 ${field('value','病例事实或角色可答内容',c.value,'缺失时保留空白')}
 ${field('minimum','最低信息要求',c.minimum,'判断资料是否充分的依据')}
 ${field('when','具体追问的触发条件',c.when||c.trial?.trigger||'')}
 ${field('cue','泛问时提供的线索',c.cue)}
 <label>病历栏目${sel('e_row',CATALOG.forms.map(v=>[v.id,v.title]),c.row,'病历栏目','wide')}</label>
 ${field('note','参考病历表述',c.note,'空白时在参考病历中引用设定原话')}
 <details><summary>查看母表边界与判读说明</summary><p>${esc(base.range)}</p>${base.judgments.map(x=>'<p>'+esc(x)+'</p>').join('')}</details>`,btn('close','取消')+btn('saveField','保存条目','check','primary',id),'drawer')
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
 modal('预选考点与披露方式',`<h3>考点配置</h3><p>恢复配置将重置本例的条目编辑与复核结果，保留已导入的问诊文本。可先在“方案与文件”中导出备份。</p><div class="row wrap">${p().kind==='copd'?btn('restore','17 项试审清单','','','trial'):''}${def()?btn('restore','病例原预选','','','template'):''}${btn('restore','取消全部考查','','','empty')}</div><hr><h3>批量设置披露方式</h3><p>只调整已开放、有事实的口述考点，资料来源与背景条目不变。</p>${['少量披露 · 以逐项询问为主','适中披露 · 开场 1 项、泛问最多 2 项','较多披露 · 开场最多 3 项、泛问最多 4 项'].map((n,i)=>btn('batch',n,'sliders','choice',['low','mid','high'][i])).join('')}`)
}
function preview(){
 const items=S.active(p()).filter(c=>c.exam);
 modal('问诊清单预览',`<h2>${esc(stageLabel())}</h2><p>${esc(p().chief||'')} · ${esc(p().audience)}</p>${items.map((c,i)=>`<div class="previewitem"><b>${i+1}. ${esc(rowName(c))}</b> ${chip('document',S.sources[c.source])}<p>${esc(wk().custom[c.id]?.ask??hints[c.id]??c.minimum??'')}</p><div class="answer">采集内容</div></div>`).join('')||'尚未选择考点。'}`,btn('formCSV','导出清单','download')+btn('print','打印清单','print','primary'),'printsheet')
}
function formCSV(){
 csv(stageLabel()+'_问诊清单',[['编号','细项ID','显示名称','建议问法或核对内容','来源','披露时机','最低信息要求','触发条件','病历栏目','病例事实'],...S.active(p()).filter(c=>c.exam).map(c=>[c.code,c.id,rowName(c),wk().custom[c.id]?.ask??hints[c.id],S.sources[c.source],S.modes[c.mode],c.minimum,c.when||c.trial?.trigger,S.rowText(c),c.value])])
}
