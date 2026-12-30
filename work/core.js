const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])),S=Studio,N=CaseNavigation;
Object.assign(glyphs,{
 star:'<path d="m12 3 2.9 5.9 6.5.95-4.7 4.58 1.11 6.47L12 17.84 6.19 20.9l1.11-6.47-4.7-4.58 6.5-.95z"/>',
 arrowRight:'<path d="M4 12h16m-7-7 7 7-7 7"/>',
 lineList:'<path d="M8 6h13M8 12h13M8 18h13M3 6h.5M3 12h.5M3 18h.5" stroke-width="2"/>',
 focus:'<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/>',
 chart:'<path d="M4 3v17h17M8 15v-5m5 5V5m5 10V9"/>',
 filter:'<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 activity:'<path d="M3 13h4l3-9 4 16 3-10 2 3h3"/>',
 orbit:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
 mark:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l4 2"/>',
 alert:'<path d="M10 4 2.4 18A1.4 1.4 0 0 0 4 20h16a1.5 1.5 0 0 0 1.5-2L14 4a2.2 2.2 0 0 0-4 0zm2 5v4m0 3v.4"/>',
 info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9v.4"/>',
 graph:'<circle cx="12" cy="12" r="3.5"/><circle cx="5" cy="5" r="2"/><circle cx="20" cy="8" r="2"/><circle cx="6" cy="20" r="2"/><circle cx="19" cy="19" r="2"/><path d="m6.5 6.5 3 3m5.5 1 3-1.5m-3.5 5.5 3 3m-10 1 2.5-3.5"/>',
 expand:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
 swap:'<path d="M3 8h17l-4-4M21 16H4l4 4"/>',
 print:'<path d="M6 9V3h12v6M6 18H3V9h18v9h-3M6 14h12v7H6z"/>',
 hide:'<path d="M3 7h18M5 7l1 13h12l1-13M9 7V4h6v3M10 11v5m4-5v5"/>'
});
const fmt=n=>String(n).padStart(2,'0'),percent=(a,b)=>b?Math.round(a*100/b)+'%':'—',act=(a,id='')=>' data-a="'+a+'" data-v="'+esc(id)+'"',btn=(a,label,ic='',css='',id='')=>'<button class="btn '+css+'"'+act(a,id)+'>'+(ic?icon(ic):'')+esc(label)+'</button>',ib=(a,label,ic,id='')=>'<button aria-label="'+esc(label)+'" title="'+esc(label)+'" class="iconbtn"'+act(a,id)+'>'+icon(ic)+'</button>',opt=(list,v)=>list.map(([k,n])=>'<option value="'+esc(k)+'"'+(k==v?' selected':'')+'>'+esc(n)+'</option>').join(''),sel=(id,list,v,title,cls='')=>'<label class="select '+cls+'"><select id="'+id+'" aria-label="'+esc(title)+'">'+opt(list,v)+'</select>'+icon('down')+'</label>',search=(id,v,placeholder)=>'<label class="find">'+icon('search')+'<input type="search" id="'+id+'" aria-label="'+placeholder+'" placeholder="'+placeholder+'" value="'+esc(v)+'"></label>',empty=(title,body='',extra='')=>'<div class="empty">'+icon('folder')+'<h3>'+esc(title)+'</h3><p>'+esc(body)+'</p>'+extra+'</div>';
const navs=[['build','病历编制','clipboard'],['evaluate','问诊评价','chart']];
const states={ok:'资料充分',partial:'待澄清',review:'待复核',miss:'确认漏问',skip:'不计入',document:'查阅资料'},colors={ok:'#15587f',partial:'#b47123',review:'#7563ae',miss:'#b64359',skip:'#8396a5',document:'#637598'},tint={ok:'#e4eef7',partial:'#f9f0e1',review:'#efebf6',miss:'#fbe9ee',skip:'#edf2f6',document:'#ebeff9'};
const chip=(s,n=states[s])=>'<span class="tag '+s+'">'+esc(n)+'</span>',key=(s,n=states[s])=>'<span class="legend"><i style="background:'+colors[s]+'"></i>'+esc(n)+'</span>';
const initSession=(id,title,raw,complete=true)=>({id,title,raw,complete,manual:{},included:true});
function applyTrial(p,extra=[]){
 const ids=new Set([...S.trials.keys(),...extra]);
 for(const {id} of S.bank(p).items)if(ids.has(id)||p.entries[id]?.exam)S.setExam(p,id,ids.has(id))
}
function makeWork(p,trial=false,demo=false){
 if(trial)applyTrial(p);
 let sessions=demo&&p.kind==='copd'?[initSession('A','未问痰量',rawCases.A),initSession('B','原始问诊',rawCases.B),initSession('C','当场追问痰量',rawCases.C),initSession('D','补问后',toText(sample(true)))]:[];
 return {p,sessions,sid:sessions.length?'B':'',custom:copyObj(S.definition(p)?.config?.custom||{}),trial,demo};
}
const initP=()=>S.createFromTemplate('copd',DEMO_TEMPLATE.chiefs[0],DEMO_TEMPLATE);
function startPlan(d,chief=d.chiefs[0]){
 const w=makeWork(S.createFromTemplate(d.id,chief,d));
 // New COPD cases include general information. The fixed 17-item demo stays separate.
 if(d.id==='copd'&&!d.config){
  const preset=w.p.teaching?.level==='standard';
  applyTrial(w.p,presetProfileIds(w.p));w.trial=true;
  if(preset)S.setDifficulty(w.p,'standard')
 }
 return w
}
const initialCase=S.templates.get('copd')||CATALOG.cases[0];
let spaces=new Map([[initialCase.id,startPlan(initialCase)]]),activeId=initialCase.id,page='home',docTab='patient',analysisTab='charts',typeCat='全部',caseQuery='',deptFilter='',scope='exam',section='',formQuery='',dataQuery='',dataScope='',turnQuery='',turnFilter='',detailFilter='',detailGroup='',pageRows=0,graphOffset=0,draftText='',editing=null;
const wk=()=>spaces.get(activeId),p=()=>wk().p,def=()=>S.definition(p()),cur=()=>wk().sessions.find(r=>r.id===wk().sid&&r.included),included=()=>wk().sessions.filter(r=>r.included);
const labelDesc=id=>({A:'未问痰量',B:'已问绝对量，患者未明确',C:'第 9 轮追问相对变化',D:'第 31、32 轮补问痰量与排痰难易'})[id]||'导入的模拟问诊';
function analysis(ss=cur()){
 const out=analyze(p(),ss||{raw:'',complete:false,manual:{}},wk().custom);
 for(const row of out.rows){if(wk().custom[row.id]?.name)row.name=wk().custom[row.id].name}
 return out;
}
const eligible=rows=>rows.filter(r=>!['document','skip'].includes(r.status)),counts=rows=>Object.fromEntries(Object.keys(states).map(k=>[k,rows.filter(r=>r.status===k).length])),grouped=rows=>[...new Set(rows.map(r=>r.group))].map(k=>{let list=rows.filter(r=>r.group===k);return {name:k,rows:list,ok:counts(list).ok,total:list.length}});
const objectList=o=>Object.entries(o),modesFor=c=>[['closed',S.modes.closed],...S.possibleModes(p(),c.source).map(k=>[k,S.modes[k]])],units=()=>S.bank(p()).items.map(q=>S.state(p(),q.id)),rowName=c=>wk().custom[c.id]?.name||c.name;
function inform(t){$('msg').textContent=t;$('msg').hidden=false;clearTimeout(inform.timer);inform.timer=setTimeout(()=>$('msg').hidden=true,3400)}
function modal(title,content,footer='',kind=''){
 const d=$('pop');if(d.open)localArchive.finishEditor();d.className=kind;d.innerHTML='<div class="modalhead"><h2 id="dialogHeading">'+esc(title)+'</h2>'+ib('close','关闭','x')+'</div><div class="modalbody">'+content+'</div>'+(footer?'<div class="modalfoot">'+footer+'</div>':'');
 if(!d.open)d.showModal();d.querySelector('.modalbody').scrollTop=0
}
function shut(){if($('pop').open){localArchive.finishEditor();$('pop').close()}$('pop').innerHTML=''}
function download(name,data,type='text/plain;charset=utf-8'){const link=document.createElement('a');let url=URL.createObjectURL(new Blob([data],{type}));link.href=url;link.download=name.replace(/[\\/:*?"<>|]/g,'_');document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),15000)}
function csv(name,lines){download(name+'.csv','\uFEFF'+lines.map(row=>row.map(val=>{let t=String(val??'');if(/^\s*[=+@-]/.test(t))t="'"+t;return '"'+t.replaceAll('"','""')+'"'}).join(',')).join('\r\n'),'text/csv;charset=utf-8')}
const stageLabel=()=>def()&&p().title===def().dx+' · 护理评估'?N.shortDx(def()):p().title;
const sessionText=s=>s.title+' · '+Transcript.parseText(s.raw).turns.length+' 轮';
function picker(){return cur()?sel('session',included().map(s=>[s.id,sessionText(s)]),wk().sid,'当前问诊记录','session') :''}
function refreshSession(){if(!cur())wk().sid=included()[0]?.id||''}
function clearFilters(){chartTopic='';displayedTurn=0;activeChart=null;detailGroup=detailFilter=turnFilter=turnQuery='';graphOffset=0}
function draw(top=false){
 if(needsInfo(page))page='info';
 if(page!=='results'||analysisTab!=='charts')activeChart=null;
 refreshSession();rememberEditing();syncRatings();localArchive.capture();sidebar();
 $('app').innerHTML=({home:welcomePage,evalHome:evaluationHome,cases:casesPage,info:informationPage,form:formPage,record:recordPage,data:dataPage,results:resultsPage,docs:docsPage})[page]()+developerInfo(true)+'<footer>问迹 · 护理问诊教学与评价系统 v'+APP_VERSION+' <span>默认本地评价，云端判读需单独确认。重要记录请导出备份。</span></footer>';
 if(page==='info')informationBind();
 classroom.refresh();setupSpecialties();routes.sync();visitStats.view();
 const selectedStep=$('app').querySelector('.phase [aria-current="step"]');
 if(selectedStep?.parentElement&&selectedStep.parentElement.scrollWidth>selectedStep.parentElement.clientWidth){
  selectedStep.parentElement.scrollLeft=selectedStep.offsetLeft-selectedStep.parentElement.offsetLeft-16
 }
 initChartControls();if(top)window.scrollTo(0,0)
}
function goto(k){
 shut();
 if(needsInfo(k)){
  if(page==='info'){inform('请先核对一般信息，点击“确认并进入问诊清单”。');return}
  k='info'
 }
 page=k;if(isAuthoring())lastAuthor=k;draw(true)
}
function step(s){wk().sid=s;clearFilters();draw()}
function caseChange(id,where='info'){if(!spaces.has(id))return;if(!wk().demo)lastPractice=activeId;activeId=id;if(!wk().demo)lastPractice=id;draftText='';scope='exam';formQuery=section='';pageRows=0;dataScope=dataQuery='';docTab='patient';analysisTab='charts';clearFilters();goto(needsInfo(where)?'info':where)}
function note(t){return '<div class="hint">'+icon('info')+'<div>'+t+'</div></div>'}
function tabs(list,chosen,action){return '<div class="tabs">'+list.map(([k,n])=>btn(action,n,'',chosen===k?'active':'',k)).join('')+'</div>'}
function noResults(){return '<div class="panel">'+empty('当前病例暂无已纳入的记录','在问诊记录中选择一份记录，或导入带说话人标记的模拟问答。',btn('nav','导入问诊文本','filter','primary','data'))+'</div>'}
