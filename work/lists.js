// Independent teaching rubrics. Neither case entries nor student sessions enter this module.
const WenjiLists = (() => {
 const master = new Map(CATALOG.basics.map(i=>[i.code,i]));
 const forms = new Map(CATALOG.forms.map(i=>[i.id,i.title]));
 const allowedModes = {patient:['direct','broad','follow','opening'],family:['family'],document:['document']};
 const schema='wenji-checklist/1';
 const levels=['通用','专科','疾病'].map(value=>[value,value]);
 const levelOf=l=>l.level||(l.dept.trim()==='通用'?'通用':'专科');
 const customRows=new WeakSet();
 const textKeys=['name','ask','minimum','when','cue'];
 const identity=()=>newKey().replace(/[^a-z0-9]/gi,'').slice(0,14);
 const next=v=>{
  const parts=v.split('.').map(Number);
  for(let i=2;i>=0;i--)if(parts[i]<999999){parts[i]++;return parts.join('.')}else parts[i]=0;
  throw Error('已达到最大版本号，请复制为新清单。')
 };
 const fresh=()=>({schema,id:'list-'+identity().toLowerCase(),version:'1.0.0',name:'',dept:'通用',items:[]});
 function fromMaster(m){
  return {code:m.code,name:m.name,ask:'',minimum:'',source:m.source,mode:allowedModes[m.source][0],row:m.rows[0],when:'',cue:''}
 }
 const examples=[
  ['一般资料','通用',['A01.01','A01.02','A01.03','A01.04','A01.05','A03.01','A03.02','A03.03','A03.04','A03.05','A04.01']],
  ['呼吸症状与活动耐力','呼吸内科',['H01.01','H01.02','H01.03','H01.04','H01.05','H03.03','H03.04','H03.05']],
  ['过敏史','通用',['C05.01','C05.02','C05.03','C05.04','C05.05','C05.06']],
  ['跌倒风险','老年护理',['H08.01','H08.02','H08.03','H08.04','H08.05']]
 ];
 const preset=n=>{
  const [name,dept,codes]=examples[n];
  return {...fresh(),name,dept,items:codes.map(code=>fromMaster(master.get(code)))}
 };
 // Whitelist fields even when a host returns richer rows than expected.
 function copy(list){
  return {schema:list.schema,id:list.id,version:list.version,name:list.name,dept:list.dept,
   ...(list.level===undefined?{}:{level:list.level}),...(list.disease===undefined?{}:{disease:list.disease}),
   items:list.items.map(({code,name,ask,minimum,source,mode,row,when,cue})=>({code,name,ask,minimum,source,mode,row,when,cue}))}
 }
 function clean(list){
  const d=copy(list);
  for(const k of ['name','dept','id','version'])d[k]=d[k].trim();
  if(d.disease!==undefined)d.disease=d.disease.trim();
  const used=new Set();
  for(const [i,item] of d.items.entries()){
   for(const k of textKeys)item[k]=item[k].trim();
   if(customRows.has(list.items[i])&&!EXTRA_CODE.test(item.code))throw Error('第 '+(i+1)+' 项为自定义条目，编号应以 X01. 开头，后接 1 至 24 个大写字母、数字或下划线。');
   if(!item.name)throw Error('请填写第 '+(i+1)+' 项的名称。');
   if(used.has(item.code))throw Error('第 '+(i+1)+' 项的编号 '+item.code+' 重复，请核对。');
   used.add(item.code)
  }
  if(!d.name||!d.dept)throw Error('请填写清单名称和适用专科。');
  if(!d.items.length)throw Error('请先从母表选择条目，或添加自定义条目。');
  validateChecklist(d);
  return d
 }
 const b=(cmd,label,ic='',cls='',value='',disabled=false)=>'<button type="button" class="wl-btn '+cls+'" data-wl="'+cmd+'" data-wv="'+esc(value)+'"'+(disabled?' disabled':'')+'>'+(ic?icon(ic):'')+esc(label)+'</button>';
 const badge=label=>'<span class="wl-chip">'+esc(label)+'</span>';
 const options=(vs,v)=>vs.map(([key,title])=>'<option value="'+esc(key)+'"'+(key===v?' selected':'')+'>'+esc(title)+'</option>').join('');
 const picker=(label,key,values,selected,disabled=false)=>'<label>'+label+'<select data-wi="'+key+'"'+(disabled?' disabled':'')+'>'+options(values,selected)+'</select></label>';
 const field=(label,key,value,limit,tag='wi',readonly=false,placeholder='')=>'<label>'+label+'<input type="text" data-'+tag+'="'+key+'" maxlength="'+limit+'" value="'+esc(value)+'" placeholder="'+esc(placeholder)+'"'+(readonly?' readonly':'')+'></label>';
 const area=(label,key,value,placeholder='')=>'<label>'+label+'<textarea rows="2" data-wi="'+key+'" maxlength="2000" placeholder="'+esc(placeholder)+'">'+esc(value)+'</textarea></label>';
 const find=(key,value,label)=>'<label class="wl-find">'+icon('search')+'<input type="search" autocomplete="off" data-wfind="'+key+'" aria-label="'+label+'" value="'+esc(value)+'" placeholder="'+label+'"></label>';
 const meta=l=>[levelOf(l),levelOf(l)==='通用'?'':l.dept,l.disease,l.items.length+' 项','v'+l.version].filter(Boolean).join(' · ');
 const bundle=(label,content,bar='')=>'<div class="wl-heading"><div><h2>'+esc(label)+'</h2><p>'+esc(content)+'</p></div><div class="wl-tools">'+bar+'</div></div>';
 const match=(q,...fields)=>fields.join(' ').toLowerCase().includes(q.trim().toLowerCase());
 let active=null;
 function reset(){
  if(active){active.abort.abort();active=null}
 }
 const dirty=()=>!!active?.dirty;
 async function mount(element,api){
  reset();
  const ref=active={dirty:false,abort:new AbortController()};
  const opt={signal:ref.abort.signal};
  element.innerHTML='<section class="wl" aria-label="独立问诊清单库"><div class="wl-status" role="alert" hidden></div><div class="wl-body" aria-live="off"></div></section>';
  const host=element.querySelector('.wl'),body=host.querySelector('.wl-body'),notice=host.querySelector('.wl-status');
  const alive=()=>ref===active&&host.isConnected;
  const at=s=>host.querySelector(s);
  let lists=[],draft=null,previous=null,selected=0,screen='index',preview=null,pending=null;
  let query='',group='',filter='',chosen=new Set(),editingQuery='',dept='',level='',busy=false;
  function alertUser(message='',tone='bad'){
   notice.textContent=message;notice.hidden=!message;notice.dataset.tone=tone;
   if(message)notice.scrollIntoView({block:'nearest'})
  }
  function show(markup,key,top=true){
   screen=key;alertUser();body.innerHTML=markup;
   if(top&&host.getBoundingClientRect().top<0)host.scrollIntoView({block:'start'})
  }
  const related=i=>typeof api.related==='function'?b('related','关联病例','','wl-link',i):'';
  function rowButtons(i){
   return b('view','查看','','wl-link',i)+b('edit','修订','pen','wl-link',i)+b('clone','复制','copy','wl-link',i)+b('export','导出 Excel','download','wl-link',i)+related(i)+b('apply','应用到病历','','wl-accent',i)
  }
  function cards(){
   const rows=lists.map((d,i)=>[d,i]).filter(([l])=>(!dept||l.dept===dept)&&(!level||levelOf(l)===level)&&match(query,l.name,l.dept,l.disease,l.id,...l.items.map(x=>x.name+' '+x.code)));
   if(!rows.length)return '<div class="wl-empty">'+icon('clipboard')+'<b>'+(lists.length?'没有匹配的清单':'还没有保存的清单')+'</b><span>'+(lists.length?'换个名称、条目或专科试试。':'可选用上方母表组合，也可以自行编制或导入 Excel。')+'</span>'+(lists.length?b('clear','清除筛选','','wl-link'):'')+'</div>';
   return rows.map(([l,i])=>'<article class="wl-list"><button type="button" class="wl-ltitle" data-wl="view" data-wv="'+i+'">'+icon('clipboard')+'<span><strong>'+esc(l.name)+'</strong><small>'+esc(meta(l))+'</small></span></button><div class="wl-tools">'+rowButtons(i)+'</div></article>').join('')
  }
  function index(){
   draft=previous=preview=pending=null;ref.dirty=false;
   const departments=Array.from(new Set(lists.map(x=>x.dept))).sort((a,b)=>a.localeCompare(b,'zh'));
   if(!departments.includes(dept))dept='';
   show(bundle('问诊清单库','同一套清单可以用于多个病例。清单只保存问诊要求，不包含患者回答。',b('example','下载 Excel 模板','download','wl-link')+b('import','导入 Excel','upload')+b('new','新建清单','plus','wl-primary'))+
    '<input type="file" hidden data-wfile accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">'+
    '<details class="wl-xhelp"><summary>如何使用 Excel 批量编辑</summary><p>在“问诊清单”中每行填写一个项目，在“清单设置”中选择通用、专科或疾病层级。疾病清单还需填写疾病名称。旧版模板仍可导入。请保留原表头、“病历栏目”和“条目母表”。每份清单支持 1 至 500 项，请使用 2 MB 以内的 .xlsx 文件。</p></details>'+
    '<div class="wl-card wl-presets"><div><h3>从母表开始</h3><small>选用后可增删条目</small></div><div class="wl-tools">'+examples.map(([name,,codes],i)=>b('preset',name+' · '+codes.length+' 项','','wl-soft',i)).join('')+'</div></div>'+
    '<section class="wl-card"><div class="wl-toolbar"><h3>已保存 <small>'+lists.length+' 套</small></h3><div class="wl-tools"><select aria-label="筛选清单层级" data-wlevel>'+options([['','全部层级'],...levels],level)+'</select><select aria-label="筛选适用专科" data-wdept>'+options([['','全部专科'],...departments.map(x=>[x,x])],dept)+'</select>'+find('library',query,'搜索清单、疾病、条目或编号')+'</div></div><div class="wl-results">'+cards()+'</div></section>','index')
  }
  async function reload(){
   const rows=await api.read();if(!alive())return;
   if(!Array.isArray(rows))throw Error('清单目录格式无效，请重新加载。');
   for(const row of rows)validateChecklist(row);
   lists=rows.map(copy);index()
  }
  function selectDraft(list,base=null,edited=false){
   draft=copy(list);previous=base;selected=0;ref.dirty=edited;editingQuery='';
   for(const item of draft.items)if(!master.has(item.code))customRows.add(item);
   if(previous)draft.version=next(previous.version);
   editor()
  }
  function listItems(){
   const rows=draft.items.map((item,i)=>[item,i]).filter(([item])=>match(editingQuery,item.name,item.code));
   if(!rows.length)return '<p class="wl-note">'+(draft.items.length?'没有符合条件的条目。':'从母表勾选，或新建自定义条目。')+'</p>';
   return rows.map(([x,i])=>'<button type="button" data-wl="select" data-wv="'+i+'" aria-current="'+(selected===i)+'"><span>'+(i+1)+'</span><span><b>'+esc(x.name||'未命名条目')+'</b><small>'+esc(x.code)+' · '+esc(forms.get(x.row))+'</small></span></button>').join('')
  }
  function editorItem(){
   const x=draft.items[selected];
   if(!x)return '<div class="wl-empty">'+icon('lineList')+'<b>添加第一项</b><span>可以从 '+master.size+' 个母表条目中批量选择。</span>'+b('master','选择母表条目','plus','wl-primary')+'</div>';
   const base=customRows.has(x)?null:master.get(x.code),fixed=base?.source==='document';
   return '<div class="wl-toolbar"><h3>条目 '+(selected+1)+' '+badge(base?'母表 · '+x.code:'自定义 · 人工复核')+'</h3><div class="wl-tools">'+b('up','上移','','wl-link','',selected===0)+b('down','下移','','wl-link','',selected===draft.items.length-1)+b('drop','移除','x','wl-danger')+'</div></div>'+
    '<div class="wl-fields">'+
    (base?'':field('自定义编号','code',x.code,28,'wi',!!previous?.items.some(it=>it.code===x.code))+
      '<p class="wl-note">以 X01. 开头，后接 1 至 24 个大写字母、数字或下划线。已保存的编号不可改动。</p>')+
    '<div class="wl-full">'+field('问诊项目','name',x.name,90,'wi',false,'填写项目名称')+'</div>'+
    picker('资料来源','source',Object.entries(S.sources),x.source,fixed)+picker('披露时机','mode',allowedModes[x.source].map(m=>[m,S.modes[m]]),x.mode,allowedModes[x.source].length===1)+
    area('建议问法或核对内容','ask',x.ask,'如何询问或核对这项资料')+area('最低信息要求','minimum',x.minimum,'判断资料是否充分的依据')+
    '<div class="wl-full">'+picker('病历栏目','row',CATALOG.forms.map(f=>[f.id,f.id+'　'+f.title]),x.row)+'</div>'+
    '<details class="wl-full"'+(x.mode==='follow'||x.when||x.cue?' open':'')+'><summary>追问条件与提示线索</summary><div class="wl-fields">'+area('触发追问的条件','when',x.when)+area('泛问时提供的线索','cue',x.cue)+'</div></details>'+
    '<p class="wl-note wl-full">新增项目和变更后的判读要求需人工复核。请勿填写患者回答、身份资料或学员成绩。</p></div>'
  }
  function currentRow(){
   const nav=at('.wl-items'),cur=at('.wl-items [aria-current="true"]');
   if(nav&&cur){
    const box=nav.getBoundingClientRect(),r=cur.getBoundingClientRect();
    if(r.top<box.top)nav.scrollTop+=r.top-box.top;
    if(r.bottom>box.bottom)nav.scrollTop+=r.bottom-box.bottom
   }
  }
  function editor(top=true){
   const previousScroll=at('.wl-items')?.scrollTop||0;
   const scope=levelOf(draft);
   show('<div class="wl-toolbar">'+b('back','返回清单库','','wl-link')+'<div class="wl-tools">'+b('preview','预览','eye')+b('xlsx','导出 Excel','download')+b('save',previous?'保存新版本':'保存清单','save','wl-primary')+'</div></div>'+
    '<section class="wl-card wl-meta"><div class="wl-edit-title"><h3>'+(previous?'修订清单':'新建清单')+'</h3>'+badge('v'+draft.version)+'<small>'+(previous?'保留旧版 v'+esc(previous.version):'保存后可应用到病历')+'</small></div>'+
    '<div class="wl-fields wl-ident">'+field('清单名称','name',draft.name,90,'wm',false,'例如呼吸症状与活动耐力')+field('清单编号','id',draft.id,63,'wm',!!previous)+
    '<label>清单层级<select data-wm="level">'+options(levels,scope)+'</select></label>'+
    (scope==='通用'?'':field('适用专科','dept',draft.dept,80,'wm',false,'例如呼吸内科'))+
    (scope==='疾病'?field('适用疾病','disease',draft.disease||'',100,'wm',false,'例如慢性阻塞性肺疾病'):'')+'</div></section>'+
    '<div class="wl-layout"><section class="wl-card wl-left"><div class="wl-toolbar"><h3>清单条目 <small>'+draft.items.length+' 项</small></h3><div class="wl-tools">'+b('master','从母表选取','','wl-accent')+b('custom','自定义','plus')+'</div></div>'+
    find('edit',editingQuery,'筛选名称或编号')+'<div class="wl-items">'+listItems()+'</div></section><section class="wl-card wl-detail">'+editorItem()+'</section></div>','edit',top);
   if(!top)at('.wl-items').scrollTop=previousScroll;
   currentRow()
  }
  function pool(){
   const existing=new Set(draft.items.map(x=>x.code));
   const matches=CATALOG.basics.filter(x=>(!group||x.code.startsWith(group))&&match(filter,x.code,x.name,CATALOG.parents[x.code.slice(0,3)]?.name,forms.get(x.rows[0])));
   if(!matches.length)return '<div class="wl-empty"><b>未找到相关条目</b><span>可更换关键词，或返回编辑页新增自定义条目。</span></div>';
   return matches.map(x=>{
    const used=existing.has(x.code);
    return '<label class="wl-choice"><input type="checkbox" data-wpick="'+esc(x.code)+'"'+(used||chosen.has(x.code)?' checked':'')+(used?' disabled':'')+'><span><b>'+esc(x.name)+'</b><small>'+esc(x.code)+' · '+esc(forms.get(x.rows[0]))+(used?' · 已添加':'')+'</small></span></label>'
   }).join('')
  }
  function pick(){
   group=filter='';chosen.clear();
   show(bundle('选择母表条目','共 '+master.size+' 项。切换章节或搜索时，已勾选的条目会保留。',b('cancelPick','取消')+b('use','添加选中项（0）','check','wl-primary','',true))+
    '<section class="wl-card"><div class="wl-toolbar"><select data-wgroup aria-label="母表章节">'+options([['','全部章节'],...Object.entries(CATALOG.groups)],group)+'</select>'+find('master',filter,'搜索项目、编号或病历栏目')+'</div><div class="wl-pool">'+pool()+'</div></section>','pick')
  }
  function showPreview(data,which){
   preview=copy(data);
   const editing=which==='preview',incoming=which==='import',i=lists.findIndex(x=>x.id===data.id);
   const actions=editing?b('toEdit','返回编辑')+b('save',previous?'保存新版本':'保存清单','save','wl-primary'):incoming?
    b('back','取消')+b('asNew',i<0?'导入并编辑':'另存新清单','pen',i<0?'wl-primary':'')+(i<0?'':b('asVersion','作为修订版编辑','pen','wl-primary',i)):
    b('back','返回清单库')+b('edit','修订','pen','',i)+b('export','导出 Excel','download','',i)+related(i)+b('apply','应用到病历','','wl-primary',i);
   let note='';
   if(incoming)note='<p class="wl-notice">'+(i<0?'已完成格式检查，导入后仍需保存。':'编号与「'+esc(lists[i].name)+'」相同。作为修订版编辑将生成 v'+esc(next(lists[i].version))+'，原清单不会被覆盖。')+'</p>';
   show(bundle(data.name,meta(data)+' · '+data.id,actions)+note+
    '<section class="wl-card wl-preview"><div class="wl-toolbar"><h3>'+(incoming?'Excel 导入核对':'清单预览')+'</h3><small>按清单顺序显示</small></div>'+
    data.items.map((x,j)=>'<article><span class="wl-index">'+(j+1)+'</span><div><h4>'+esc(x.name)+' '+badge(x.code)+'</h4><small>'+esc([S.sources[x.source],S.modes[x.mode],forms.get(x.row)].join(' · '))+'</small>'+
     [['建议问法',x.ask],['最低要求',x.minimum],['追问条件',x.when],['提示线索',x.cue]].filter(([,v])=>v).map(([k,v])=>'<p><b>'+k+'</b>'+esc(v)+'</p>').join('')+'</div></article>').join('')+'</section>'+
    (which==='view'&&api.canArchive!==false?'<div class="wl-toolbar"><small>归档后不再列入当前清单库。</small>'+b('archive','归档清单','archive','wl-danger',i)+'</div>':''),which)
  }
  function confirmAction(which,list){
   pending=list;
   const apply=which==='apply';
   show(bundle(apply?'将清单应用到病历':'归档清单',list.name+' · '+meta(list))+
    '<section class="wl-card wl-confirm"><h3>'+(apply?esc(api.targetLabel||'当前病历'):esc(list.name))+'</h3><p>'+
    (apply?'将合并这套清单的 '+list.items.length+' 个条目。通用条目保留已有专科细项、判读要求和陈述者。请核对重叠项目，补充病例事实后再生成提示词。':'清单会从当前目录移除。已经使用这套清单的病历将保留原有设置。')+
    '</p><div class="wl-tools">'+b('back','取消')+b(apply?'confirmApply':'confirmArchive',apply?'确认应用':'确认归档',apply?'check':'archive',apply?'wl-primary':'wl-danger')+'</div></section>',which)
  }
  async function run(cmd,value){
   const i=Number(value),item=lists[i];
   switch(cmd){
    case 'reload':await reload();break;
    case 'back':if(!ref.dirty||confirm('尚未保存的编辑将丢失，确定返回清单库？'))index();break;
    case 'clear':query=dept=level='';index();break;
    case 'new':selectDraft(fresh());at('[data-wm="name"]').focus();break;
    case 'preset':selectDraft(preset(i),null,true);break;
    case 'example':await api.excelOut(clean({...preset(0),level:'通用'}));break;
    case 'import':at('[data-wfile]').click();break;
    case 'export':await api.excelOut(clean(item));break;
    case 'xlsx':await api.excelOut(clean(draft));break;
    case 'clone':selectDraft({...copy(item),id:fresh().id,name:('副本 · '+item.name).slice(0,90),version:'1.0.0'},null,true);break;
    case 'edit':selectDraft(item,item);break;
    case 'view':showPreview(item,'view');break;
    case 'related':await api.related(copy(item));break;
    case 'apply':case 'archive':confirmAction(cmd,item);break;
    case 'confirmApply':{
     await api.apply(copy(pending));if(alive())index();break
    }
    case 'confirmArchive':{
     const archived=pending;
     await api.remove(copy(archived));if(!alive())return;
     lists=lists.filter(x=>x.id!==archived.id);index();alertUser('已归档「'+archived.name+'」。','ok');break
    }
    case 'asNew':{
     const exists=lists.some(x=>x.id===preview.id);
     selectDraft({...preview,id:exists?fresh().id:preview.id,version:exists?'1.0.0':preview.version},null,true);break
    }
    case 'asVersion':selectDraft(preview,item,true);break;
    case 'preview':showPreview(clean(draft),'preview');break;
    case 'toEdit':editor();break;
    case 'save':{
     const valid=clean(draft);
     if(!previous&&lists.some(x=>x.id===valid.id))throw Error('清单编号与现有清单相同，请更换编号或从清单库选择修订。');
     if(previous&&previous.id!==valid.id)throw Error('修订时请保留原清单编号。');
     const saved=await api.save(valid);if(!alive())return;
     validateChecklist(saved);
     lists=[copy(saved),...lists.filter(x=>x.id!==saved.id)];query=dept=level='';index();
     alertUser('已保存「'+saved.name+'」v'+saved.version+'，共 '+saved.items.length+' 项。','ok');break
    }
    case 'select':selected=i;editor(false);break;
    case 'master':pick();break;
    case 'cancelPick':editor();break;
    case 'use':{
     if(!chosen.size)break;
     if(draft.items.length+chosen.size>500)throw Error('每套清单最多 500 项，请减少选择。');
     selected=draft.items.length;
     for(const code of chosen)draft.items.push(fromMaster(master.get(code)));
     editingQuery='';ref.dirty=true;editor();break
    }
    case 'custom':{
     if(draft.items.length>=500)throw Error('每套清单最多 500 项。');
     selected=draft.items.length;
     draft.items.push({code:'X01.'+identity().toUpperCase(),name:'',ask:'',minimum:'',source:'patient',mode:'direct',row:10,when:'',cue:''});
     customRows.add(draft.items[selected]);editingQuery='';ref.dirty=true;editor(false);at('[data-wi="name"]').focus();break
    }
    case 'up':case 'down':{
     const dest=selected+(cmd==='up'?-1:1);
     if(dest<0||dest>=draft.items.length)return;
     [draft.items[dest],draft.items[selected]]=[draft.items[selected],draft.items[dest]];
     selected=dest;ref.dirty=true;editor(false);break
    }
    case 'drop':{
     if(!confirm('从本清单移除「'+(draft.items[selected].name||'未命名条目')+'」？'))return;
     draft.items.splice(selected,1);
     selected=Math.max(0,Math.min(selected,draft.items.length-1));ref.dirty=true;editor(false);break
    }
   }
  }
  async function work(action){
   if(busy||!alive())return;
   busy=true;alertUser();body.inert=true;body.setAttribute('aria-busy','true');
   try{await action()}catch(error){
    if(alive())alertUser(error.message||'未能完成操作，请重试。')
   }finally{busy=false;body.inert=false;body.removeAttribute('aria-busy')}
  }
  host.addEventListener('click',e=>{
   const t=e.target.closest('[data-wl]');
   if(!t||t.disabled||busy)return;
   const {wl,wv}=t.dataset;
   if(['save','confirmApply','confirmArchive','reload','xlsx','export','example','related'].includes(wl))work(()=>run(wl,wv));
   else run(wl,wv).catch(error=>alertUser(error.message))
  },opt);
  host.addEventListener('input',e=>{
   if(busy)return;
   const t=e.target,{wm,wi,wfind}=t.dataset;
   if(wfind==='library'){query=t.value;at('.wl-results').innerHTML=cards();return}
   if(wfind==='master'){filter=t.value;at('.wl-pool').innerHTML=pool();return}
   if(wfind==='edit'){editingQuery=t.value;at('.wl-items').innerHTML=listItems();return}
   if(wm&&!t.readOnly&&t.tagName!=='SELECT'){draft[wm]=t.value;ref.dirty=true}
   if(wi&&!t.readOnly&&t.tagName!=='SELECT'){
    ref.dirty=true;draft.items[selected][wi]=t.value;
    if(['name','code'].includes(wi))at('.wl-items').innerHTML=listItems()
   }
  },opt);
  host.addEventListener('change',e=>{
   if(busy)return;
   const t=e.target,{wi,wpick}=t.dataset;
   if(t.hasAttribute('data-wfile')&&t.files?.length){
    const file=t.files[0];t.value='';
    work(async()=>{
     if(!/\.xlsx$/i.test(file.name))throw Error('请选择 Excel 工作簿（.xlsx）。');
     if(file.size>2000000)throw Error('Excel 文件超过 2 MB，请使用原模板整理后再导入。');
     const list=await api.excelIn(file);if(!alive())return;
     validateChecklist(list);showPreview(clean(list),'import')
    });return
   }
   if(t.hasAttribute('data-wdept')){dept=t.value;at('.wl-results').innerHTML=cards();return}
   if(t.hasAttribute('data-wlevel')){level=t.value;at('.wl-results').innerHTML=cards();return}
   if(t.dataset.wm==='level'){
    draft.level=t.value;
    if(draft.level==='通用')draft.dept='通用';
    else if(draft.dept.trim()==='通用')draft.dept='';
    if(draft.level!=='疾病')delete draft.disease;
    ref.dirty=true;editor(false);at('[data-wm="level"]').focus({preventScroll:true});return
   }
   if(t.hasAttribute('data-wgroup')){group=t.value;at('.wl-pool').innerHTML=pool();return}
   if(wpick){
    if(t.checked)chosen.add(wpick);else chosen.delete(wpick);
    const use=at('[data-wl="use"]');use.disabled=!chosen.size;use.innerHTML=icon('check')+'添加选中项（'+chosen.size+'）';return
   }
   if(wi&&t.tagName==='SELECT'){
    const item=draft.items[selected];
    item[wi]=wi==='row'?Number(t.value):t.value;ref.dirty=true;
    if(wi==='source')item.mode=allowedModes[item.source][0];
    if(wi==='source'||wi==='mode'){at('.wl-detail').innerHTML=editorItem();at('[data-wi="'+wi+'"]').focus({preventScroll:true})}
    if(wi==='row')at('.wl-items').innerHTML=listItems()
   }
  },opt);
  window.addEventListener('beforeunload',e=>{if(alive()&&ref.dirty){e.preventDefault();e.returnValue=''}},opt);
  show('<div class="wl-empty" role="status"><span>正在读取问诊清单库…</span>'+b('reload','重新加载','','wl-link')+'</div>','loading');
  await work(reload)
 }
 return {mount,dirty,reset}
})();
