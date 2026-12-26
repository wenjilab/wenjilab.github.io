// 两个一级入口共用当前方案。所有记录均留在本次页面内。
let lastAuthor='cases',lastPractice=activeId,lastLoadPage='form';
const isAuthoring=()=>['cases','form','docs'].includes(page);
const newKey=()=>globalThis.crypto?.randomUUID?.()||Date.now()+'-'+Math.random().toString(36).slice(2);
function sidebar(){
 const work=wk(),dirty=savedStates.get(work)!==stateStamp(work),active=isAuthoring()?'build':'evaluate',num=S.metrics(p()).assessed;
 $('nav').innerHTML=`<div class="brand"><svg viewBox="0 0 44 44" fill="none" aria-hidden="true"><defs><linearGradient id="logo-grad" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#7eacc9"/><stop offset="1" stop-color="#466f98"/></linearGradient></defs><rect width="44" height="44" rx="13" fill="url(#logo-grad)"/><path d="M17 8H27V17H36V27H27V36H17V27H8V17H17Z" fill="#fff" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/><path d="M5 22H15L18 18L21 27L25 15L28 22H39" stroke="#4e7da4" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><div><strong>问迹 <span lang="en">WENJI</span></strong><small>护理问诊教学与评价</small></div></div>
 <div class="navtitle">工作区</div><nav aria-label="主要功能">${navs.map(([id,name,ic])=>'<button '+act('area',id)+' class="'+(active===id?'current':'')+'" '+(active===id?'aria-current="page"':'')+'>'+icon(ic)+name+'</button>').join('')}</nav>
 <div class="sidecase"><div class="between"><small>${work.demo?'演示方案':'当前方案'}</small>${ib('settings','修改方案','settings')}</div>
 <button class="side-name" ${act('plans')} title="切换已打开的方案">${esc(stageLabel())}${icon('swap')}</button>
 <div class="side-count"><span><b>${num}</b> 个考点</span><span><b>${included().length}</b> 份问诊</span></div>
 <button class="side-save" ${act('bundle')}>${icon('download')} 保存当前方案</button></div>
 <div class="navspace"></div><svg class="side-pulse" viewBox="0 0 200 46" fill="none" aria-hidden="true"><path d="M0 24H43Q48 24 51 19T59 24H77L83 31L91 4L99 43L107 24H124Q132 12 140 24H200" stroke="#648bab" stroke-width="1.3"/><circle cx="107" cy="24" r="3" fill="#527c9a"/></svg><div class="helper"><button ${act('theory')}>${icon('book')}设计依据</button><button ${act('files')}>${icon('folder')}方案与文件</button></div>
 <div class="local-state${dirty?' dirty':''}"><i></i>${dirty?'本方案未保存':'本地处理'}<span>v${APP_VERSION}</span></div>`;
}
function head(title,desc,bar=''){
 const author=isAuthoring(),tabsHere=author?[['cases','选择病例'],['form','问诊清单'],['docs','病历与提示词']]:[['data','问诊记录'],['charts','图表总览'],['detail','考点明细'],['compare','记录对比'],['review','病历对照'],['draft','采集病历']];
 const tab=page==='results'?analysisTab:page;
 const caption=page==='cases'?'':desc;
 const meta=page==='results'&&cur()?turnLen(cur())+' 轮问答':page==='cases'?'':S.metrics(p()).assessed+' 个考点';
 return `<header class="top"><div class="heading"><div class="row"><h1>${author?'病历编制':'问诊评价'}</h1>${wk().demo?'<span class="demo">独立示例</span>':''}</div>${caption?'<div class="subhead">'+caption+'</div>':''}</div>
 <div class="row controls">${bar}${ib('full','切换全屏','expand')}</div></header>
 <div class="between tabbar phase"><div class="tabs">${tabsHere.map(([k,n],i)=>'<button class="btn '+(tab===k?'active':'')+'" '+act('phase',k)+(tab===k?' aria-current="step"':'')+'>'+(author?'<span class="step-no">'+fmt(i+1)+'</span>':'')+n+'</button>').join('')}</div>
 <div class="meta">${meta}</div></div>
 ${wk().demo?'<div class="demo-warning between wrap"><span>当前为慢阻肺模拟示例，与自己的问诊记录分开保存。</span>'+btn('returnPractice','返回我的方案','swap','link')+'</div>':''}`
}
function caseLine(){return '<button class="link caseName" '+act('plans')+' title="切换方案">'+esc(p().department||'自建病例')+'<span>/</span>'+esc(stageLabel())+'<span class="case-version">'+esc(versionText(p()))+'</span>'+icon('swap')+'</button>'}
function plansDialog(){
 modal('切换方案','<p>当前页面共打开 '+spaces.size+' 个方案。每个方案分别保留考点、问诊记录和复核结果。</p>'+[...spaces].map(([id,w])=>btn('switchPlan',(w.demo?'示例 · ':'')+w.p.title+' · '+versionText(w.p)+'　'+w.sessions.length+' 份记录',id===activeId?'mark':'file','choice',id)).join(''),btn('load','从本机打开','folder')+btn('nav','选择新病例','plus','primary','cases'))
}
function changeArea(v){
 if(v==='build'){if(wk().demo)caseChange(lastPractice,lastAuthor);else goto(isAuthoring()?'cases':lastAuthor)}
 else if(page==='results')goto('data');else if(cur()){analysisTab='charts';clearFilters();goto('results')}else goto('data')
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
 return `<section class="panel importpanel">
 <div class="intake-main"><div class="row"><span class="square">${icon('speech')}</span><h2>导入问诊对话</h2></div>
 <p class="sub">把 AISP 的逐轮对话粘贴到这里，或选择 UTF-8 格式的 TXT 文件。请仅使用脱敏模拟问诊。</p>
 <label id="dropzone" tabindex="0" for="textFile"><span>${icon('upload')}</span><b>选择或拖入 TXT 文件</b><small>支持批量导入，每个文件对应一份记录</small></label>
 <div class="row wrap">${btn('paste','粘贴问诊文本','plus','primary')}${btn('load','打开已有方案','folder')}</div></div>
 <div class="intake-side"><div class="between wrap"><h3>本次评价</h3>${btn('plans','切换','swap','link')}</div>
 <h2>${esc(stageLabel())}</h2><p class="sub">${esc(p().chief||p().department||'自建方案')}</p>
 <div class="minirow">${chip('ok',S.metrics(p()).assessed+' 个已选考点')}${btn('nav','查看清单','clipboard','link','form')}</div>
 <p class="sub">${p().kind==='copd'?'慢阻肺部分考点可自动判读，结果可逐项复核。':'本病例需逐项复核。带清单编号的提问可按编号定位。'}</p>
 <hr><p class="sub">先看看评价效果</p>${btn('demo','查看慢阻肺示例','chart','soft')}<p class="sub">示例独立打开，不计入当前方案。</p></div></section>`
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
function saveLocal(full){
 const obj=full?{...wk(),schema:'nursing-lab/1',versions:recordVersions(p())}:p(),txt=JSON.stringify(obj,null,2);
 if(new Blob([txt]).size>16000000)throw Error('方案超过 16 MB，请分批保存。');
 download(stageLabel()+(full?'_完整方案':'_病例配置')+'.json',txt,'application/json');
 if(full){markSaved();sidebar()}shut();inform(full?'已请求下载当前完整方案，请核对文件。':'已请求下载配置，不含问诊记录。')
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
