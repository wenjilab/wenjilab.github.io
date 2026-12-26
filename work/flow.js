// 两个一级入口共用当前方案。待确认草稿与已确认方案分开保存。
let lastAuthor='home',lastPractice=activeId,lastLoadPage='form';
const isAuthoring=()=>['home','cases','form','docs'].includes(page);
const newKey=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
const brandImage=/*BRAND_IMAGE*/,brandCompact=/*BRAND_COMPACT*/;
function versionButton(){
 return `<button type="button" class="version-link" ${act('versions')} aria-label="查看版本记录 v${APP_VERSION}" aria-haspopup="dialog" title="查看版本记录">v${APP_VERSION}</button>`
}
function developerInfo(mobile=false){
 return `<div class="site-credit${mobile?' mobile-credit':''}">${mobile?'<b>问迹 WENJI · '+versionButton()+'</b>':''}<span>开发者 <strong lang="en">HF FENG</strong></span><span>联系方式 <a href="mailto:24984@qq.com">24984@qq.com</a></span></div>`
}
function sidebar(){
 const work=wk(),active=isAuthoring()?'build':'evaluate',num=S.metrics(p()).assessed;
 $('nav').innerHTML=`<a class="brand" ${act('home')} href="${esc(online?siteRoot:location.pathname)}" aria-label="问迹 WENJI · 返回主页" title="返回主页">
  <picture><source media="(max-width:1050px)" srcset="${brandCompact}"><img src="${brandImage}" alt="问迹 WENJI · 护理问诊教学与评价"></picture>
 </a>
 <div class="navtitle">教学工作台</div><nav aria-label="主要功能">${navs.map(([id,name,ic])=>'<button '+act('area',id)+' class="'+(active===id?'current':'')+'" '+(active===id?'aria-current="page"':'')+'>'+icon(ic)+name+'</button>').join('')}</nav>
 ${['home','evalHome'].includes(page)?'':`<div class="sidecase"><div class="between"><small>${work.demo?'演示方案':'当前方案'}</small>${ib('settings','修改方案','settings')}</div>
 <button class="side-name" ${act('plans')} title="切换已打开的方案">${esc(stageLabel())}${icon('swap')}</button>
 <div class="side-count"><span><b>${num}</b> 个考点</span><span><b>${included().length}</b> 份问诊</span></div>
 <button class="side-save" ${act('bundle')}>${icon('download')} 导出当前方案</button></div>`}
 ${isAuthoring()?editingSidebar():ratingsSidebar()}<div class="helper"><button aria-label="设计依据" title="设计依据" ${act('theory')}>${icon('book')}设计依据</button><button aria-label="方案与文件" title="方案与文件" ${act('files')}>${icon('folder')}方案与文件</button></div>
 ${localArchive.indicator()}${developerInfo()}`;
}
function head(title,desc,bar=''){
 const author=isAuthoring(),tabsHere=author?[['cases','选择病例'],['form','问诊清单'],['docs','病历与提示词']]:[['data','问诊记录'],['charts','图表总览'],['detail','考点明细'],['compare','记录对比'],['review','病历对照'],['draft','采集病历']];
 const tab=page==='results'?analysisTab:page;
 const caption=page==='cases'?'':desc;
 const meta=page==='results'&&cur()?turnLen(cur())+' 轮问答':page==='cases'?'':S.metrics(p()).assessed+' 个考点';
 return `<header class="top site-head"><div class="site-title">${classroom.sideButton()}<div class="heading"><div class="row"><h1>${author?'病历编制':'问诊评价'}</h1>${wk().demo?'<span class="demo">独立示例</span>':''}</div>${caption?'<div class="subhead">'+caption+'</div>':''}</div>
 </div><div class="row controls">${bar}${classroom.buttons()}</div></header>
 <div class="between tabbar phase"><div class="tabs" role="group" aria-label="工作步骤">${tabsHere.map(([k,n],i)=>'<button class="btn '+(tab===k?'active':'')+'" '+act('phase',k)+(tab===k?' aria-current="step"':'')+'>'+(author?'<span class="step-no">'+fmt(i+1)+'</span>':'')+n+'</button>').join('')}</div>
 <div class="meta">${meta}</div></div>
 ${wk().demo?'<div class="demo-warning between wrap"><span>慢阻肺教学示例 · 修改仅本次有效，不计入个人记录。</span>'+btn('returnPractice','返回我的方案','swap','link')+'</div>':''}`
}
function caseLine(){return '<button class="link caseName" '+act('plans')+' title="切换方案">'+esc(p().department||'自建病例')+'<span>/</span>'+esc(stageLabel())+'<span class="case-version">'+esc(versionText(p()))+'</span>'+icon('swap')+'</button>'}
function plansDialog(){
 modal('切换方案','<p>当前页面共打开 '+spaces.size+' 个方案。每个方案分别保留考点、问诊记录和复核结果。</p>'+[...spaces].map(([id,w])=>btn('switchPlan',(w.demo?'示例 · ':'')+[profileName(w.p),w.p.title,versionText(w.p)].filter(Boolean).join(' · ')+'　'+w.sessions.length+' 份记录',id===activeId?'mark':'file','choice',id)).join(''),btn('load','从本机打开','folder')+btn('nav','选择新病例','plus','primary','cases'))
}
function changeArea(v){
 const destination=v==='build'?'home':'evalHome';
 if(wk().demo)caseChange(lastPractice,destination);else goto(destination)
}
function phase(v){
 if(['cases','form','docs','data'].includes(v)){
   if(v==='docs')docTab='patient';
   goto(v);return
 }
 if(!cur()){goto('data');inform('请先导入问诊文本或查看独立示例。');return}
 analysisTab=v;clearFilters();goto('results')
}
function showDemo(){
 if(!wk().demo)lastPractice=activeId;
 if(!spaces.has('example')){
   const d=makeWork(initP(),true,true);
   d.p.title='慢阻肺 · 试审清单';spaces.set('example',d);markSaved(d)
 }
 caseChange('example','results')
}
function cloneEmpty(){
 const fresh=makeWork(JSON.parse(JSON.stringify(p())));
 fresh.custom=JSON.parse(JSON.stringify(wk().custom));
 fresh.p.id=newKey();fresh.p.title=('副本 · '+p().title).slice(0,100);
 const id='copy-'+newKey();spaces.set(id,fresh);caseChange(id,'form');inform('已复制当前病历和考点，新方案不含问诊记录。')
}
function noImportInDemo(){
 if(!wk().demo)return false;
 modal('在独立方案中导入','<p>您正在查看模拟示例。可以复制当前病历和清单，再导入自己的问诊文本。</p>',btn('returnPractice','返回我的方案')+btn('clone','复制为空白方案','copy','primary'));return true
}
function authorChecks(){
 const all=S.active(p()),selected=all.filter(c=>c.exam&&c.source!=='document'&&c.mode!=='closed');
 const missing=selected.filter(c=>!c.value),sources=selected.filter(c=>c.source!==S.speaker(p()));
 let msg=[];
 if(!selected.length)msg.push('尚未勾选可口述的考点。');
 if(missing.length)msg.push('有 '+missing.length+' 个口述考点缺少病例事实，提示词将跳过这些项目。');
 if(sources.length)msg.push('有 '+sources.length+' 项需要其他来源补充。');
 if(!msg.length)return note('复制患者提示词，在 AISP 中手动配置病例。问诊结束后，回到“问诊评价”导入逐轮文本。');
 return '<div class="check-warn"><div>'+esc(msg.join(''))+'</div><div class="row wrap">'+missing.slice(0,6).map(c=>btn('edit',rowName(c),'pen','link',c.id)).join('')+btn('nav','核对清单','clipboard','link','form')+'</div></div>'
}
function uploadPanel(){
 return `<section class="importpanel workspace-intake">
 <div class="intake-main panel"><h2>导入问诊对话</h2>
 <p class="sub">导入 AISP 导出的文本，或直接粘贴逐轮问答。每行请标明说话人。</p>
 <label id="dropzone" tabindex="0" for="textFile"><span>${lessonArt(true,0)}</span><b>选择或拖入 TXT 文件</b><small>支持批量导入 · UTF-8 编码 · 每个文件一份问诊</small></label>
 <div class="row wrap">${btn('paste','粘贴问诊文本','speech','primary')}${btn('load','打开已有方案','folder')}</div>
 <div class="intake-privacy">${icon('shield')}<span>仅导入脱敏模拟资料。记录保存在本机，共用电脑请在使用后清除。</span></div></div>
 <div class="intake-side panel"><div class="between wrap"><h3>本次评价</h3>${btn('plans','切换方案','swap','link')}</div>
 <h2>${esc(stageLabel())}</h2><p class="sub">${esc(p().chief||p().department||'自建方案')}</p>
 <div class="minirow">${chip('ok',S.metrics(p()).assessed+' 个已选考点')}${btn('nav','查看清单','clipboard','link','form')}</div>
 <p class="sub">${p().kind==='copd'?'慢阻肺部分考点可自动判读，结果可逐项复核。':'本病例需逐项复核。带清单编号的提问可按编号定位。'}</p>
 <div class="sample-action"><span>${icon('lecture')}课堂示例</span><p>使用独立的模拟记录，演示如何从图表回查问答证据。</p>${btn('demo','查看慢阻肺示例','chart','soft')}</div></div></section>`
}
function pastePreview(){
 const val=$('rawText').value,box=$('pastePreview'),c=$('recordFull');c.checked=false;c.disabled=true;
 if(!val.trim()){box.textContent='';return}
 try{
  const {turns,ambiguous}=readInterview(val);c.disabled=ambiguous;
  box.textContent='识别到 '+turns.length+' 轮问答'+(ambiguous?'，有连续提问或回答缺失，本次按片段处理。':'。请核对角色与末轮内容。');
  box.className=ambiguous?'gold':'valid-paste'
 }catch(error){box.textContent=error.message;box.className='gold'}
}
let pendingFiles=[],fileSeq=0;
async function stageFiles(input){
 if(noImportInDemo())return;
 const files=Array.from(input);if(!files.length)return;
 const wid=activeId,stamp=++fileSeq,group=[],errs=[];
 for(const f of files){
  try{
    if(f.size>700000)throw Error('文件过大，每份最多 700 KB');
    if(!/\.(txt|md)$/i.test(f.name)&&f.type!=='text/plain')throw Error('请选择 UTF-8 编码的 TXT 文本');
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());
    const parsed=readInterview(raw),title=f.name.replace(/\.[^.]+$/,'').slice(0,64);
    if(wk().sessions.some(r=>r.raw.trim()===raw.trim()&&r.title===title)||group.some(r=>r.raw.trim()===raw.trim()&&r.title===title))throw Error('同名同内容记录已存在');
    group.push({title,raw,n:parsed.turns.length,ambiguous:parsed.ambiguous||title.endsWith('_片段')})
  }catch(error){errs.push(f.name+' · '+error.message)}
 }
 if(wid!==activeId||stamp!==fileSeq)return;
 pendingFiles=group;
 modal('核对导入记录','<p>尚未写入方案。只勾选已经核实完整的问诊。其余按片段处理，不能据此认定漏问。</p>'+
 (group.filter(r=>!r.ambiguous).length>1?'<label class="check"><input type="checkbox" id="allFull">所有可勾选记录都已核实为完整问诊</label>':'')+
 group.map((r,i)=>'<label class="check filecheck"><input type="checkbox" id="full_'+i+'" '+(r.ambiguous?'disabled':'')+'><span>'+esc(r.title)+'<small>'+r.n+' 轮 · '+(r.ambiguous?'有缺失或标为片段':'勾选为完整问诊')+'</small></span></label>').join('')+
 errs.map(s=>'<p role="alert">'+esc(s)+'</p>').join(''),btn('cancelFiles','取消')+(group.length?btn('acceptFiles','导入 '+group.length+' 份记录','upload','primary'):''))
}
function acceptFiles(){
 const saved=wk().sessions.length,old=wk().sid;
 try{
  for(let [i,r] of pendingFiles.entries())newRecord(r.title,r.raw,!r.ambiguous&&$('full_'+i).checked);
  rememberRatings(activeId,wk().sessions.slice(saved));
  const n=pendingFiles.length;pendingFiles=[];goto(n===1?'results':'data');inform('已导入 '+n+' 份问诊。')
 }catch(e){wk().sessions.length=saved;wk().sid=old;modal('请核对文件','<p>'+esc(e.message)+'</p>',btn('close','关闭'))}
}
function draftView(){
 return '<section class="panel block"><div class="between wrap"><h2>护理入院评估草稿</h2><div class="row wrap">'+btn('draftCopy','复制草稿','copy','primary')+btn('draftTxt','下载 TXT','download')+btn('phase','对照病历','pages','','review')+'</div></div>'+note('仅收录本次问答中有原话支持、判为充分的资料。点击“病历对照”核对遗漏。')+'<pre id="draftBody">'+esc(draft())+'</pre></section>'
}
async function copyLocal(text,id){
 try{await navigator.clipboard.writeText(text);inform('已复制')}
 catch{const el=$(id);try{const range=document.createRange();range.selectNodeContents(el);window.getSelection().removeAllRanges();window.getSelection().addRange(range);if(document.execCommand('copy'))return inform('已复制')}catch{}inform('请选中内容后复制，电脑可按 Ctrl+C')}
}
function fullPlan(w){return {...w,schema:'nursing-lab/1',versions:recordVersions(w.p)}}
function saveLocal(full,w=wk()){
 const obj=full?fullPlan(w):w.p,txt=JSON.stringify(obj,null,2);
 if(new Blob([txt]).size>16000000)throw Error('方案超过 16 MB，请分批保存。');
 download((w===wk()?stageLabel():w.p.title)+(full?'_完整方案':'_病例配置')+'.json',txt,'application/json');
 if(full){markSaved(w);sidebar()}shut();inform(full?'已请求下载当前完整方案，请核对文件。':'已请求下载配置，不含问诊记录。')
}
const savedStates=new WeakMap();
function stateStamp(w){return JSON.stringify([w.p,w.custom,w.sessions])}
function markSaved(w=wk()){savedStates.set(w,stateStamp(w))}
for(const w of spaces.values())markSaved(w);
function anyUnsaved(){return [...spaces.values()].some(w=>savedStates.get(w)!==stateStamp(w))}
document.addEventListener('dragover',e=>{if(e.target.closest?.('#dropzone')){e.preventDefault();e.target.closest('#dropzone').classList.add('over')}});
document.addEventListener('dragleave',e=>e.target.closest?.('#dropzone')?.classList.remove('over'));
document.addEventListener('drop',e=>{if(!e.dataTransfer?.files?.length)return;e.preventDefault();const z=e.target.closest?.('#dropzone');if(z){z.classList.remove('over');stageFiles(e.dataTransfer.files)}});
document.addEventListener('keydown',e=>{if(e.target.id==='dropzone'&&[' ','Enter'].includes(e.key)){e.preventDefault();$('textFile').click()}});
