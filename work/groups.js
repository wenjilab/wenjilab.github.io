// Catalogue placement is independent of the clinical department and scoring
// scope. Old templates need no rewrite. Group names are plain data, never IDs
// in selectors, property names on objects, or unescaped HTML.
const CaseGroups=(()=>{
 function where(d){
  return N.surgery.placement(d)
 }
 const same=(a,b)=>a.category===b.category&&a.section===b.section;
 const label=g=>g.category+' / '+(g.category==='外科'&&N.surgery.branches.includes(g.section)?'基本外科 / ':'')+specialtyLabel(g.section);
 function directory(rows){
  const groups=new Map();
  for(const d of rows){
   const {category,section}=where(d);
   if(!groups.has(category))groups.set(category,new Set());
   groups.get(category).add(section)
  }
  const sort=(values,preset)=>{
   const keys=new Set(values);
   return [...preset.filter(v=>keys.has(v)),...[...keys].filter(v=>!preset.includes(v))]
  };
  const cats=sort(groups.keys(),N.groups.map(g=>g[0]));
  const sections=c=>sort(groups.get(c)||[],N.ordered);
  const all=cats.flatMap(category=>sections(category).map(section=>({category,section})));
  return {cats,sections,all,ordered:[...new Set(all.map(g=>g.section))]}
 }
 function catalog(){
  return directory(S.templates.values())
 }
 // Templates can be added to an existing group straight from the export
 // dialog. Choosing automatic placement does not copy any local identifiers.
 function releaseOptions(d){
  const options=directory(published.cases).all;
  if(d?.catalogGroup&&!options.some(g=>same(g,d.catalogGroup)))options.push(d.catalogGroup);
  const selected=options.findIndex(g=>d?.catalogGroup&&same(g,d.catalogGroup));
  return '<label>病例分组'+sel('releaseGroup',[['','随专科自动分组'],...options.map((g,i)=>[String(i+1),label(g)])],selected>=0?String(selected+1):'','病例分组','wide')+'</label>'
 }
 function releaseChoice(d,dept){
  const options=directory(published.cases).all;
  if(d?.catalogGroup&&!options.some(g=>same(g,d.catalogGroup)))options.push(d.catalogGroup);
  const choice=$('releaseGroup').value;
  if(choice){
   const group=options[Number(choice)-1];
   if(!group)throw Error('分组已更新，请重新打开导出窗口。');
   return group
  }
  // If a whole specialty was renamed, keep subsequent additions with it.
  const cohort=published.cases.filter(v=>v.dept===dept);
  const first=cohort[0]?.catalogGroup;
  return first&&cohort.every(v=>same(where(v),first))?first:null
 }
 async function mount(slot,{cms,button,done,message}){
  slot.innerHTML='<div class="wa-box" role="status">正在核对病例版本和云端草稿…</div>';
  const {rows,snapshot}=await cms('groups');
  if(!slot.isConnected)return;
  const tree=directory(rows),chosen=new Set();
  const options=(xs,title)=>'<option value="">'+title+'</option>'+xs.map(v=>'<option value="'+esc(v)+'">'+esc(specialtyLabel(v))+'</option>').join('');
  const form=(id,title,options)=>'<label>'+title+'<select id="'+id+'">'+options+'</select></label>';
  const control=(id,text)=>'<button type="button" class="wa-btn" data-wg="'+id+'">'+text+'</button>';
  const mode=(id,text)=>'<button type="button" class="wa-btn" data-wg-mode="'+id+'">'+text+'</button>';
  const choose=id=>slot.querySelector('#wg'+id);
  slot.innerHTML='<div class="wa-lead"><div><h1>病例分组</h1><p>使用最新云端草稿，未建草稿的病例采用线上版本。调整分组保留原专科和评分清单。</p></div>'+
   '<div class="wa-tools">'+button('shortcut','刷新分组','','groups')+button('shortcut','云端草稿','','drafts')+'</div></div>'+
   '<div class="wg-layout"><section class="wg-list"><div class="wg-fields">'+
   form('wgCat','专科大类',options(tree.cats,'全部大类'))+form('wgSection','细分组',options(tree.ordered,'全部细分组'))+
   '<label>查找病例<input type="search" id="wgQuery" placeholder="病例名、专科或编号"></label></div>'+
   '<div class="wg-selection"><label><input type="checkbox" id="wgAll"> 选择当前结果</label><span role="status" id="wgCount"></span>'+control('clear','清空选择')+'</div>'+
   '<div class="wa-records" id="wgRows"></div></section>'+
   '<section class="wa-box wg-panel"><div class="wg-modes" role="group" aria-label="分组操作">'+mode('move','移动病例')+mode('rename','修改组名')+'</div>'+
   '<div id="wgSettings"></div><hr><p id="wgSummary" aria-live="polite"></p>'+
   '<button class="wa-btn wa-primary" type="button" id="wgSave">保存为云端草稿</button>'+
   '<p class="wg-note">保存后可核对并下载本批署名文件。手动提交至 GitHub，发布通过后两站同步生效。</p></section></div>';
  let op='move',shown=[];
  const filtered=()=>{
   const cat=choose('Cat').value,section=choose('Section').value,term=choose('Query').value.trim().toLowerCase();
   return rows.filter(r=>{
    const g=where(r);
    return (!cat||cat===g.category)&&(!section||section===g.section)&&
     [r.id,r.dx,r.dept,g.category,specialtyLabel(g.section),N.surgery.sectionName(r)].join(' ').toLowerCase().includes(term)
   })
  };
  const affected=()=>{
   if(op==='move')return rows.filter(r=>chosen.has(r.id));
   const category=choose('Cat').value,section=choose('Section').value;
   return category?rows.filter(r=>where(r).category===category&&(!section||where(r).section===section)):[]
  };
  function counts(){
   const picked=shown.filter(r=>chosen.has(r.id)).length,all=choose('All');
   all.checked=!!shown.length&&picked===shown.length;
   all.indeterminate=picked>0&&picked<shown.length;
   all.disabled=op==='rename'||!shown.length;
   choose('Count').textContent=shown.length+' 例'+(op==='move'?'　已选 '+chosen.size+' 例':'');
   const n=affected().length;
   choose('Summary').textContent=op==='move'?'本次选中 '+n+' 份病例。已在目标组的病例将自动跳过。':
    n?'本次改名影响整组 '+n+' 份病例，包括搜索后隐藏的病例。':'请先选定一个专科大类。';
   choose('Save').disabled=!n
  }
  function list(){
   shown=filtered();
   choose('Rows').innerHTML=shown.map(r=>'<article><label class="wa-choice">'+
    (op==='move'?'<input type="checkbox" data-wg-case="'+esc(r.id)+'" '+(chosen.has(r.id)?'checked':'')+'>':'')+
    '<span><strong>'+esc(r.dx)+'</strong><small>'+esc(label(where(r)))+(N.surgery.sharedGallbladder(r)?'（基本外科共用）':'')+'　·　'+esc(r.id)+'　·　v'+esc(r.version)+'</small></span></label>'+
    '<span class="wg-status'+(r.draft?' wg-draft':'')+'">'+(r.draft?'云端草稿':'已发布')+'</span></article>').join('')||
    '<p class="wg-empty">没有匹配的病例。</p>';
   counts()
  }
  function settings(){
   for(const b of slot.querySelectorAll('[data-wg-mode]'))b.setAttribute('aria-pressed',String(b.dataset.wgMode===op));
   slot.querySelector('[data-wg="clear"]').hidden=op==='rename';
   const box=choose('Settings');
   if(op==='move'){
    box.innerHTML='<div class="wg-fields">'+form('wgDestination','移至', '<option value="">请选择目标分组</option>'+
     tree.all.map((g,i)=>'<option value="'+i+'">'+esc(label(g))+'</option>').join('')+'<option value="new">＋ 新建分组</option>')+
     '<div id="wgNew" hidden><label>所属大类<input list="wgCats" maxlength="32" id="wgNewCat" placeholder="选择或输入大类"></label>'+
     '<datalist id="wgCats">'+tree.cats.map(v=>'<option value="'+esc(v)+'"></option>').join('')+'</datalist>'+
     '<label>新细分组名称<input id="wgNewSection" maxlength="32" placeholder="例如，术前评估"></label></div></div>';
    choose('Destination').onchange=()=>{choose('New').hidden=choose('Destination').value!=='new'}
   }else{
    const cat=choose('Cat').value,section=choose('Section').value;
    box.innerHTML='<p>只选大类可修改大类名。再选细分组可修改该组名称。</p>'+
     (cat?'<div class="wg-fields"><label>将「'+esc(section?specialtyLabel(section):cat)+'」改为<input id="wgRename" maxlength="32" placeholder="输入新名称"></label></div>':'')
   }
  }
  function edits(){
   const name=s=>{
    const v=s.trim();
    if(!v||v.length>32||['全部','已收藏'].includes(v)||/[\u0000-\u001f]/.test(v))throw Error('组名须为 1 至 32 个字符，不能使用“全部”或“已收藏”。');
    return v
   };
   if(op==='move'){
    const target=choose('Destination').value;
    if(!target)throw Error('请指定目标分组。');
    const group=target==='new'?{category:name(choose('NewCat').value),section:name(choose('NewSection').value)}:tree.all[+target];
    if(target==='new'&&tree.all.some(g=>g.category===group.category&&specialtyLabel(g.section)===specialtyLabel(group.section)))throw Error('目标组已存在，请从列表直接选择。');
    const rows=affected().filter(r=>!same(where(r),group)).map(r=>({id:r.id,catalogGroup:group}));
    return [rows,'移至「'+label(group)+'」']
   }
   const category=choose('Cat').value,section=choose('Section').value;
   const next=name(choose('Rename').value);
   if(section?tree.sections(category).some(v=>specialtyLabel(v)===specialtyLabel(next)):tree.cats.includes(next))throw Error('该组名已存在。如需合并，请使用“移动病例”。');
   const rows=affected().map(r=>({id:r.id,catalogGroup:section?{category,section:next}:{category:next,section:where(r).section}}));
   return [rows,'将「'+(section?label({category,section}):category)+'」改为「'+next+'」']
  }
  choose('Cat').onchange=()=>{
   const cat=choose('Cat').value;
   choose('Section').innerHTML=options(cat?tree.sections(cat):tree.ordered,'全部细分组');
   if(op==='rename')settings();
   list()
  };
  choose('Section').onchange=()=>{if(op==='rename')settings();list()};
  choose('Query').oninput=list;
  choose('All').onchange=()=>{for(const r of shown)chosen[choose('All').checked?'add':'delete'](r.id);list()};
  choose('Rows').onchange=e=>{
   const id=e.target.dataset.wgCase;
   if(id){chosen[e.target.checked?'add':'delete'](id);counts()}
  };
  slot.querySelector('[data-wg="clear"]').onclick=()=>{chosen.clear();list()};
  for(const b of slot.querySelectorAll('[data-wg-mode]'))b.onclick=()=>{
   if(b.dataset.wgMode===op)return;
   op=b.dataset.wgMode;message();settings();list()
  };
  choose('Save').onclick=async()=>{
   const wrap=slot.querySelector('.wg-layout');
   try{
    message();
    const [changes,summary]=edits();
    if(!changes.length)throw Error('所选病例均已在目标组。');
    const ids=new Set(changes.map(r=>r.id)),hidden=changes.filter(c=>!shown.some(r=>r.id===c.id)).length;
    const prior=rows.filter(r=>r.draft&&ids.has(r.id)).length;
    if(!confirm(summary+'，涉及 '+changes.length+' 份病例'+(hidden?'（含当前列表未显示的 '+hidden+' 份）':'')+'。'+
      (prior?'其中 '+prior+' 份将沿用现有草稿的全部修订。':'')+'保存为待发布草稿？'))return;
    wrap.inert=true;
    const result=await cms('regroup',{snapshot,changes});
    if(!slot.isConnected)return;
    if(!Array.isArray(result)||result.length!==changes.length||result.some((r,i)=>r.item.id!==changes[i].id||!same(where(r.item),changes[i].catalogGroup)))throw Error('保存结果与选择不一致，请刷新分组。');
    await done(result)
   }catch(e){if(slot.isConnected)message(e.message)}
   finally{wrap.inert=false}
  };
  settings();list()
 }
 return {where,label,directory,catalog,releaseOptions,releaseChoice,mount}
})();
