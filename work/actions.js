document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-a]');if(!el)return;
 const {a,v}=el.dataset;
 try{
 if(page==='info'&&!$('pop').open&&a!=='confirmInformation'&&!informationVitalsValid()){
  e.preventDefault();return
 }
 switch(a){
 case 'nav':if(v==='docs')docTab='patient';if(v==='results'&&page!=='results'){analysisTab='charts';clearFilters()}goto(v);break;
 case 'confirmInformation':confirmInformation();break;
 case 'printRecord':printAuthored();break;
 case 'copyRecord':await copyLocal(authoredText(),'authoredRecord');break;
 case 'resetPersona':delete p().persona;p().updated=Date.now();draw();$('persona-language-normal')?.focus({preventScroll:true});break;
 case 'userAccess':memberUI.open();break;
 case 'memberMode':memberUI.open(v);break;
 case 'memberAdmin':shut();await adminUI.open(true,'overview');break;
 case 'memberExit':await memberUI.logout();break;
 case 'memberSubmit':await memberUI.submit();break;
 case 'present':classroom.toggle();break;
 case 'foldSide':classroom.fold();break;
 case 'scale':classroom.rescale(Number(v));break;
 case 'full':try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{inform('可使用浏览器全屏快捷键 F11')}break;
 case 'close':stagedLibrary=null;pendingFiles=[];shut();break;
 case 'theory':case 'logic':referencePage();break;
 case 'files':filesDialog();break;
 case 'hybrid':await WenjiAI.dialog();break;
 case 'managementReview':await WenjiAI.dialog(true);break;
 case 'aiClear':WenjiAI.clear();break;
 case 'adminPanel':shut();adminUI.open(true);break;
 case 'versions':versionHistory();break;
 case 'playIntro':if(online){shut();welcomeIntro.replay()}break;
 case 'visitOptions':visitStats.dialog();break;
 case 'visitSave':visitStats.save();break;
 case 'visitOff':visitStats.save(true);break;
 case 'localData':localArchive.manage();break;
 case 'continueRecent':continueRecent();break;
 case 'resumeEditing':resumeEditing(v);break;
 case 'resumeDraft':localArchive.resumeDraft(v);break;
 case 'deleteSelectedLocal':localArchive.removeSelected();break;
 case 'clearEditing':clearEditing();break;
 case 'selectEditing':selectEditing();break;
 case 'toggleEditing':toggleEditing();break;
 case 'guide':welcomeGuide(+v);break;
 case 'ratingGuide':ratingGuide(Number(v));break;
 case 'continueRating':resumeRating(recentRating());break;
 case 'resumeRating':resumeRating(v);break;
 case 'clearRatings':clearRatings();break;
 case 'selectRatings':selectRatings();break;
 case 'toggleRatings':toggleRatings();break;
 case 'dismissSave':dismissSave();break;
 case 'resumeLocal':localArchive.resume(v);break;
 case 'exportLocal':saveLocal(true,spaces.get(v));break;
 case 'deleteLocal':localArchive.remove(v);break;
 case 'clearLocal':localArchive.remove();break;
 case 'reloadLocal':location.reload();break;
 case 'recoverLocal':localArchive.recover();break;

 case 'bundle':case 'planOnly':saveLocal(a==='bundle');break;
 case 'phase':phase(v);break;
 case 'home':
  if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button>0)return;
  e.preventDefault();changeArea('build');break;
 case 'area':changeArea(v);break;
 case 'demo':showDemo();break;
 case 'returnPractice':caseChange(lastPractice,'data');break;
 case 'plans':plansDialog();break;
 case 'switchPlan':caseChange(v,isAuthoring()?'form':'data');break;
 case 'clone':cloneEmpty();break;
 case 'draftCopy':await copyLocal(draft(),'draftBody');break;
 case 'draftTxt':download('本次护理入院评估草稿.txt',draft());break;
 case 'feedback':feedbackDialog();break;
 case 'saveFeedback':saveFeedback();break;
 case 'load':lastLoadPage=isAuthoring()?'form':'data';shut();$('projectFile').click();break;
 case 'caseDisplay':caseDisplay=v==='list'?'list':'card';draw();break;
 case 'bookmark':changeBookmark(v);break;
 case 'category':
  typeCat=v;deptFilter='';draw();
  document.querySelector('[data-a="category"][aria-pressed="true"]')?.focus?.({preventScroll:true});break;
 case 'specialty':chooseSpecialty(v);break;
 case 'surgicalLeaf':chooseSurgicalLeaf(v);break;
 case 'shiftDepts':shiftSpecialties(Number(v));break;
 case 'resetCases':typeCat='全部';caseQuery=deptFilter='';draw();break;
 case 'setup':setup(v);break;
 case 'chartPaste':chartImport.open();break;
 case 'chartExample':chartImport.example();break;
 case 'chartAnalyze':chartImport.review();break;
 case 'chartBack':chartImport.back();break;
 case 'chartApply':chartImport.apply();break;
 case 'paperPrint':printPaper();break;
 case 'create':{let id='new-'+Date.now();spaces.set(id,makeWork(seedProfile(S.create('custom'))));caseChange(id);scope='all';draw();configure();break}
 case 'reroll':{
 if(wk().demo||wk().sessions.length||!hasProfile(p()))return;
 if(!confirm('重新生成当前模拟患者的一般资料？将替换上述个人信息，保留病史、主诉、考点和披露设置。'))return;
 const previous=profileName(p());
 for(let i=0;i<4;i++){seedProfile(p());if(previous!==profileName(p()))break}
 invalidateInfo();p().updated=Date.now();draw();inform('已重新生成模拟患者资料');break}
 case 'adoptFresh':case 'adopt':{let k=document.querySelector('input[name="chief"]:checked')?.value,d=S.templates.get(v),text=k==='other'?$('otherChief').value.trim():d.chiefs[k];
 if(!text)return inform('请先选择或填写主诉');
 const existing=matchingSpace(d,text);
 if(existing&&a!=='adoptFresh'){caseChange(existing[0]);break}
 const id=spaces.has(v)?'case-'+newKey():v;
 spaces.set(id,startPlan(d,text));caseChange(id);break}
 case 'catalogTools':catalogDialog();break;
 case 'newCaseFile':caseExportDialog(v==='revise');break;
 case 'downloadCase':await downloadCase();break;
 case 'cloudSaveCase':await downloadCase('draft');break;
 case 'downloadSigned':await downloadCase('signed');break;
 case 'manageSave':if(adminUI.identity().active)caseExportDialog(!adminUI.isCopy());break;
 case 'manageDashboard':if(adminUI.identity().active){shut();await adminUI.open(true,'overview')}break;
 case 'manageDrafts':if(adminUI.identity().active){shut();await adminUI.open(true,'drafts')}break;
 case 'previewExport':if(justExported)stageDefinitions([justExported]);break;
 case 'readCases':shut();$('caseFile').click();break;
 case 'checkCatalog':await checkCatalog(true);break;
 case 'acceptCatalog':applyCatalog();break;
 case 'acceptLocalCases':applyLocal();break;
 case 'clearPreviews':clearLocalCases();break;
 case 'settings':configure();break;
 case 'commitSettings':{if(!$('planTitle').value.trim()||($('planChief')&&!$('planChief').value.trim()))return inform('方案名称和主诉不能为空');
 p().title=$('planTitle').value.trim();p().audience=$('audience').value;if($('planDept'))p().department=$('planDept').value.trim();if($('planChief')&&$('planChief').value.trim()!==p().chief){S.setChief(p(),$('planChief').value.trim());invalidateInfo()}shut();draw();break}
 case 'scope':scope=v;pageRows=0;draw();break;
 case 'prevRows':case 'nextRows':pageRows+=a==='prevRows'?-1:1;draw();break;
 case 'hxOpen':openEncounter();break;

 case 'hxUpgrade':upgradeEncounter();break;
 case 'edit':editField(v);break;
 case 'saveField':saveField(v);break;
 case 'resetQ':scope='all';section=formQuery='';pageRows=0;draw();break;
 case 'addRows':{for(const inp of document.querySelectorAll('[data-exam]')){if(!inp.checked){let id=inp.dataset.exam;S.setExam(p(),id,true);if(S.state(p(),id).mode==='closed')S.setOpen(p(),id,true)}}draw();inform('已勾选本页项目');break}
 case 'preview':preview();break;
 case 'preset':preset();break;
 case 'difficulty':scenario.open();break;
 case 'lessonMode':scenario.setMode(v);break;
 case 'scReset':case 'scLevel':case 'scMode':case 'scApply':scenario.change(a,v);break;
 case 'restore':{
 if(!confirm('确认更新此病例的考点配置并重置复核结果？'))return;
 let w=wk();if(v==='empty'){for(let c of S.active(p()))if(c.exam&&!Object.hasOwn(profileFields,c.code))S.setExam(p(),c.id,false)}
 else{let fresh=def()?S.createFromTemplate(def().id,p().chief,def()):initP();fresh.audience=p().audience;fresh.title=p().title;fresh.id=p().id;fresh.department=p().department;
 if(v==='trial')applyTrial(fresh);
 // A checklist preset must not replace confirmed registration or performance settings.
 for(const {id} of profileItems(p())){
  if(p().entries[id])fresh.entries[id]=copyObj(p().entries[id]);
  else delete fresh.entries[id]
 }
 for(const k of ['registration','persona','encounterKey']){
  if(p()[k]!==undefined)fresh[k]=copyObj(p()[k]);else delete fresh[k]
 }
 delete fresh.hxEdit;
 if(p().hxEdit)updateHistory(fresh,copyObj(p().hxEdit));
 w.trial=v==='trial';w.p=fresh;w.custom=copyObj(def()?.config?.custom||{})}
 w.sessions.forEach(s=>s.manual={});shut();scope='exam';section=formQuery='';pageRows=0;clearFilters();draw();break}
 case 'batch':{if(wk().sessions.some(r=>Object.keys(r.manual).length)&&!confirm('批量修改后将重置本方案的复核，请先确认已备份。继续？'))return;let n=S.batch(p(),v);wk().sessions.forEach(s=>s.manual={});shut();draw();inform('已设置 '+n+' 项的披露方式');break}
 case 'formCSV':formCSV();break;
 case 'upload':if(!noImportInDemo())$('textFile').click();break;
 case 'cancelFiles':pendingFiles=[];shut();break;
 case 'acceptFiles':acceptFiles();break;
 case 'paste':if(!noImportInDemo())pasteDialog();break;
 case 'addRecord':{
 const revert=prepareAssessment();
 try{newRecord($('recordName').value,$('rawText').value,$('recordFull').checked)}
 catch(er){revert();$('pasteErr').textContent=er.message;break}
 draftText='';goto('results');visitStats.summarize([cur()]);WenjiAI.offer();break}
 case 'resetData':dataQuery=dataScope='';draw();break;
 case 'inclAll':case 'exclAll':{
 const matches=filteredData();
 for(const s of matches)s.included=a==='inclAll';
 if(a==='inclAll')rememberRatings(activeId,matches);
 clearFilters();draw();break}
 case 'viewRaw':showText(wk().sessions.find(s=>s.id===v));break;
 case 'selectTurn':{const rec=wk().sessions.find(r=>r.id===el.dataset.sid);if(!rec?.included)return inform('该记录已排除，纳入后可回查考点。');wk().sid=rec.id;clearFilters();draw();showTurn(+v);break}
 case 'remove':if(confirm('移除本次导入的记录及其复核结果？')){wk().sessions=wk().sessions.filter(s=>s.id!==v);clearFilters();draw()}break;
 case 'viewResult':wk().sid=v;analysisTab='charts';clearFilters();goto('results');break;
 case 'compare':analysisTab='compare';goto('results');break;
 case 'analysisTab':analysisTab=v;clearFilters();draw();break;
 case 'status':case 'group':case 'clearFilter':shut();analysisTab='detail';detailGroup=a==='group'?v:'';detailFilter=a==='status'?v:'';draw(true);break;
 case 'matrix':{const [i,id]=v.split('|');wk().sid=included()[+i].id;draw();showDetail(id);break}
 case 'topic':chooseTopic(v);break;
 case 'scrub':moveTurn($('turn-slider').value,Number(v));break;
 case 'turn':showTurn(+v);break;
 case 'detail':showDetail(v);break;
 case 'transcript':showText(cur());break;
 case 'judge':{
 let s=cur(),status=$('judgement').value,turn=+$('judgeTurn').value,note=$('judgeNote').value.trim(),old=s.manual[v];
 if(status==='ok'&&!turn){$('feedbackErr').textContent='请指定支持该项的问答轮次。';return}
 if(status==='miss'&&!note){$('feedbackErr').textContent='请填写确认漏问的理由。';return}
 if(!status)delete s.manual[v];else s.manual[v]={status,turn,note};
 const o=analysis();if(status&&!o.rows.find(r=>r.id===v)?.reviewed){if(old)s.manual[v]=old;else delete s.manual[v];$('feedbackErr').textContent=o.warnings.at(-1)||'当前证据不支持这一结论。';return}
 shut();draw();visitStats.update(s);inform('复核已应用，图表和明细已同步');break}
 case 'svg':if($(v))saveSvg(v);break;
 case 'enlarge':if($(v))modal(({radar:'问诊主题充分率',network:'问诊关系网络图',timeline:'问诊话轮轨迹'})[v],'<div class="largePlot">'+$(v).outerHTML.replace('id="'+v+'"','id="bigplot"')+'</div>',btn('svg','导出 SVG','download','',v)+btn('close','关闭','','primary'),'zoom');break;
 case 'doc':docTab=v;draw();break;
 case 'actual':phase('draft');break;
 case 'copy':await copyLocal(documentText(),'documentText');break;
 case 'txt':download(docs.find(i=>i[0]===docTab)[1]+'.txt',documentText());break;
 case 'rawSave':{let s=wk().sessions.find(a=>a.id===v);download(s.title+'.txt',s.raw);break}
 case 'export':outputDialog();break;
 case 'csv':case 'csvall':resultCsv(a==='csvall');break;
 case 'report':{shut();analysisTab='charts';clearFilters();draw();let extra=document.createElement('div');extra.className='printExtra';extra.innerHTML='<h2>'+esc(sessionText(cur()))+'</h2>'+detailList(analysis());$('app').append(extra);window.print();extra.remove();break}
 case 'print':window.print();break;
 }
 }catch(er){inform(er.message)}
});
document.addEventListener('change',async e=>{
 let t=e.target,v=t.value;
 try{
 if(personaChange(t)){draw();$(t.id)?.focus({preventScroll:true});return}
 if(t.dataset.editing){selectEditing(t.dataset.editing,t.checked);return}
 if(t.dataset.rating){selectRatings(t.dataset.rating,t.checked);return}
 if(t.dataset.disclose){scenario.change('item',v,t.dataset.disclose);return}
 if(t.dataset.exam){let id=t.dataset.exam;S.setExam(p(),id,t.checked);if(t.checked&&S.state(p(),id).mode==='closed')S.setOpen(p(),id,true);draw();return}
 if(t.id.startsWith('practiceOpen_')){
  const id=t.id.slice('practiceOpen_'.length);S.setOpen(p(),id,v==='yes');
  wk().sessions.forEach(s=>delete s.manual[id]);draw();return
 }
 if(t.id.startsWith('mode_')){let id=t.id.slice(5);S.write(p(),id,{mode:v});wk().sessions.forEach(s=>delete s.manual[id]);draw();return}
 switch(t.id){
 case 'session':step(v);break;
 case 'releaseMode':setReleaseMode(v);break;
 case 'graphPage':chartTopic='';displayedTurn=0;graphOffset=+v;draw();break;
 case 'openPlan':caseChange(v);break;
 case 'documentKind':docTab=v;draw();break;
 case 'dept':chooseSpecialty(v,true);break;
 case 'section':section=v;pageRows=0;draw();break;
 case 'e_source':{const modes=S.possibleModes(p(),v);$('editModes').innerHTML=sel('e_mode',[['closed',S.modes.closed],...modes.map(k=>[k,S.modes[k]])],modes.includes('direct')?'direct':modes[0],'披露时机','wide');break}
 case 'dataScope':dataScope=v;draw();break;
 case 'detailFilter':detailFilter=v;draw();break;
 case 'detailGroup':detailGroup=v;draw();break;
 case 'caseFile':{const files=Array.from(t.files);t.value='';await previewCases(files);break}
 case 'projectFile':if(t.files[0]){let file=t.files[0];t.value='';if(file.size>16e6)throw Error('文件过大，请使用问迹导出的方案文件');loadPlan(JSON.parse(await file.text()))}break;
 case 'textFile':{const arr=Array.from(t.files);t.value='';await stageFiles(arr);break}
 case 'allFull':pendingFiles.forEach((r,i)=>{if(!r.ambiguous)$('full_'+i).checked=t.checked});break;
 }
 if(t.dataset.incl){let s=wk().sessions.find(s=>s.id===t.dataset.incl);s.included=t.checked;if(t.checked)rememberRatings(activeId,[s]);clearFilters();draw()}
 }catch(err){inform(err.message)}
});
document.addEventListener('input',e=>{
 const t=e.target;if(t.id==='rawText'){pastePreview();$('pasteErr').textContent=''}
 if(t.id==='caseSearch'){caseQuery=t.value;$('caselist').innerHTML=caseCards()}
 if(t.id==='formSearch'){formQuery=t.value;pageRows=0;$('questions').innerHTML=questionTable()}
 if(t.id==='dataSearch'){dataQuery=t.value;$('dataList').innerHTML=dataList()}
 if(t.id==='otherChief')document.querySelector('input[name="chief"][value="other"]').checked=true;
});
document.addEventListener('keydown',e=>{if(e.target.matches('svg g[data-a]')&&[' ','Enter'].includes(e.key)){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))}});
$('pop').addEventListener('click',e=>{if(e.target===$('pop')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)shut()}});
window.addEventListener('beforeunload',e=>{if(localArchive.needsWarning()){e.preventDefault();e.returnValue=''}});
$('pop').addEventListener('close',()=>{if(!$('pop').open)scenario.clear()});
localArchive.start()
