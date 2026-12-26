// Same-origin navigation. URL fragments are fixed page names. A private view can
// only be resumed from this open document's own history, never from a shared URL.
const routes=(()=>{
 const active=online&&typeof window.history?.pushState==='function';
 const results={charts:'图表总览',detail:'考点明细',compare:'记录对比',review:'病历对照',draft:'采集病历'};
 const views=new Map([
  ['',{page:'home',title:'病历编制'}],
  ['cases',{page:'cases',title:'病例库'}],
  ['evaluate',{page:'evalHome',title:'问诊评价'}],
  ['build/checklist',{page:'form',title:'问诊清单',local:true}]
 ]);
 for(const [doc,title] of docs)views.set('build/documents/'+doc,{page:'docs',doc,title,local:true});
 for(const prefix of ['evaluate','demo']){
  const demo=prefix==='demo',kind={demo,local:!demo};
  views.set(prefix+'/records',{...kind,page:'data',title:'问诊记录'});
  for(const [tab,title] of Object.entries(results)){
   views.set(demo&&tab==='charts'?'demo':prefix+'/'+tab,{...kind,page:'results',tab,title})
  }
 }
 const keys=new WeakMap();
 function key(plan){
  if(!keys.has(plan))keys.set(plan,newKey());
  return keys.get(plan)
 }
 const address=()=>location.hash.replace(/^#\/?/,'');
 function current(){
  for(const [slug,v] of views){
   if(page!==v.page||v.doc&&v.doc!==docTab||v.tab&&v.tab!==analysisTab)continue;
   if(v.demo!==undefined&&v.demo!==!!wk().demo)continue;
   return slug
  }
  return ''
 }
 let moving=false,started=false;
 function sync(replace=false){
  if(moving||!started)return;
  const slug=current(),v=views.get(slug);
  document.title=(v.demo?'教学示例 · ':'')+v.title+' · 问迹 WENJI';
  if(!active)return;
  const hash=slug?'#/'+slug:'',same=location.hash===hash;
  const marker=v.local?key(wk()):null;
  if(same&&window.history.state?.view===marker)return;
  // No plan IDs, search terms, scores, names or interview text in history.
  try{window.history[replace||same?'replaceState':'pushState']({view:marker},'',location.pathname+location.search+hash)}
  catch{/* The workspace still works if browser history changes are restricted. */}
 }
 function visit(initial=false){
  if(!started)return;
  if(!active){draw();return}
  const slug=address(),v=views.get(slug);
  if(!initial&&slug===current())return;
  if($('pop').open){sync(true);inform('请先完成或关闭当前窗口，再切换页面。');return}
  const plan=wk().demo?spaces.get(lastPractice):wk();
  const needsPlan=v?.local&&(initial||!plan||window.history.state?.view!==key(plan));
  moving=true;
  try{
   if(!v||needsPlan){
    changeArea(slug.startsWith('evaluate/')?'evaluate':'build');
    if(needsPlan)inform(slug.startsWith('evaluate/')?'请先选择本机问诊记录或导入文本。':'请先选择病例或打开本机病历。')
   }else if(v.demo){
    if(!wk().demo)showDemo();
    if(v.page!==page||v.tab&&analysisTab!==v.tab)phase(v.tab||v.page)
   }else if(v.page==='home'||v.page==='evalHome'){
    changeArea(v.page==='home'?'build':'evaluate')
   }else{
    if(wk().demo)changeArea('build');
    if(v.doc){docTab=v.doc;goto('docs')}
    else phase(v.tab||v.page)
   }
  }finally{moving=false;sync(true)}
 }
 function start(){
  started=true;
  if(active){
   window.addEventListener('popstate',()=>visit());
   window.addEventListener('hashchange',()=>visit())
  }
  visit(true)
 }
 return {start,sync}
})();
