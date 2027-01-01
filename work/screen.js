const turnLen=s=>Transcript.parseText(s.raw).turns.length;
function dataPage(){
 const top=head('问诊评价',wk().sessions.length?caseLine():'',wk().demo?btn('clone','复制为空白方案','copy','primary'):wk().sessions.length?btn('upload','导入 TXT','upload')+btn('paste','粘贴问答','plus','primary'):'');
 if(!wk().sessions.length)return top+uploadPanel();
 const hint=wk().demo?'四份示例来自同一病例，用于比较不同追问方式，不能视为四名学生的成绩。':reviewHint(p())+'问诊片段不能直接判为漏问。';
 return top+
 `<section class="panel eval-records"><div class="between wrap toolbar"><div class="row wrap filter-records">${search('dataSearch',dataQuery,'搜索记录或问答原文')}${sel('dataScope',[['','全部记录'],['sample','内置模拟'],['input','导入文本'],['review','含待复核项'],['partial','含待澄清项'],['miss','含确认漏问项'],['complete','完整问诊'],['clip','问诊片段'],['included','已纳入'],['excluded','已排除']],dataScope,'记录范围')}</div>
 <span class="muted">已纳入评价 <b>${included().length}</b> / ${wk().sessions.length} 份</span></div>
 <div id="dataList">${dataList()}</div></section>
 <div class="between wrap eval-next"><span>${included().length?hint:'请勾选要纳入评价的记录。'}</span>${included().length?'<div class="row wrap">'+btn('compare','对比记录','chart')+btn('nav','查看图表','graph','primary','results')+'</div>':''}</div>`
}
const isSample=s=>['A','B','C','D'].includes(s.id);
function filteredData(){return wk().sessions.filter(s=>(!dataQuery||[s.title,s.raw].join(' ').toLowerCase().includes(dataQuery.toLowerCase()))&&(!dataScope||(['review','partial','miss'].includes(dataScope)&&analysis(s).rows.some(r=>r.status===dataScope))||({sample:isSample(s),input:!isSample(s),complete:s.complete,clip:!s.complete,included:s.included,excluded:!s.included})[dataScope]))}
function dataList(){
 const arr=filteredData();
 if(!arr.length)return empty(wk().sessions.length?'未找到匹配记录':'该病例尚无问诊记录','支持带角色标记的脱敏模拟问答。',wk().sessions.length?btn('resetData','清除筛选'):btn('paste','粘贴问答','plus','primary'));
 return `<div class="scroll"><table class="dtable record-table"><thead><tr><th>纳入</th><th>记录名称</th><th>轮数</th><th>完整性</th><th>资料充分</th><th>待澄清</th><th>待复核</th><th>操作</th></tr></thead><tbody>${arr.map(s=>{
 const r=analysis(s),c=counts(r.rows),n=eligible(r.rows).length;
 return `<tr class="${!s.included?'faded':s.id===wk().sid?'viewing':''}"><td><input type="checkbox" aria-label="纳入${esc(s.title)}" data-incl="${esc(s.id)}" ${s.included?'checked':''}></td><td><button class="namebtn"${act('viewRaw',s.id)}>${esc(s.title)}<small>${isSample(s)?s.id+' · 模拟问诊':'个人记录'}${s.id===wk().sid?'　当前':''}</small></button></td><td>${r.turns.length}</td><td>${s.complete?'完整':'片段'}</td><td>${n?(c.review===n?'待复核':c.ok+' / '+n):'—'}</td><td>${c.partial}</td><td>${c.review}</td><td><div class="row tight">${btn('viewRaw','原文','','link',s.id)}${s.included?btn('viewResult','查看结果','','link',s.id):''}${isSample(s)?'':ib('remove','移除记录','hide',s.id)}</div></td></tr>`
 }).join('')}</tbody></table></div><div class="toolbar row wrap eval-batch"><span class="muted">匹配 ${arr.length} 份</span>${btn('inclAll','纳入匹配项','','link')}${btn('exclAll','排除匹配项','','link')}</div>`
}
function pasteDialog(){
 modal('粘贴问诊文本',assessmentPicker()+`<p>每行标注说话人。支持护生、护士、患者、AISP、家属等角色。请先去除真实身份信息。</p><label>记录名称<input class="wide" maxlength="64" id="recordName" placeholder="如　小组 1 · 第一次练习"></label><label>逐轮问答<textarea id="rawText" rows="9" spellcheck="false" placeholder="护生：您这几天咳痰吗？&#10;患者：有，咳的是黄痰。">${esc(draftText)}</textarea></label><div id="pastePreview" aria-live="polite"></div><label class="check"><input id="recordFull" disabled type="checkbox">已核实这是完整问诊，保留了全部问答</label>${note('问诊片段可回查已获得的资料，不能直接判为漏问。确认后请留意本地保存状态。共用电脑请在使用后清除本地数据。')}<div id="pasteErr" role="alert"></div>`,btn('close','取消')+btn('addRecord','解析并查看结果','chart','primary'))
}
function newRecord(title,raw,complete){
 if(!raw.trim())throw Error('请先填写问诊原文。');
 const parsed=Transcript.parseText(raw);
 if(wk().demo)throw Error('请先退出独立示例');
 if(title.trim()&&wk().sessions.some(r=>r.title===title.trim().slice(0,64)&&r.raw.trim()===raw.trim()))throw Error('同名同内容的记录已存在，请检查是否重复导入。');
 if(parsed.ambiguous)complete=false;
 // A deleted or manually named session may already occupy the next default number.
 let label=title.trim().slice(0,64);
 if(!label){
  const names=new Set(wk().sessions.map(s=>s.title));
  let next=wk().sessions.filter(s=>!isSample(s)).length+1;
  do{label='导入问诊 '+next++}while(names.has(label))
 }
 const s=initSession('u'+newKey(),label,raw,complete);
 if(wk().evaluationOnly)s.external=true;
 analysis(s);wk().sessions.push(s);wk().sid=s.id;dataScope=dataQuery='';clearFilters();analysisTab='charts'
}
function assessmentDecision(r){
 const ask=({direct:'主动询问',follow:'追问核实',volunteer:'主动披露',none:'未见提问',uncertain:'待核对提问',na:'不适用'})[r.ask]||'待核对提问';
 const info=({ok:'回答充分',partial:'部分取得',unknown:'已问不详',absent:'未见资料',review:'资料待复核',skip:'不适用',document:'查阅资料'})[r.information]||states[r.status];
 const paper=r.recordable?(r.status==='partial'?'注明待补问':'采纳证据'):'暂不写入';
 return {ask,info,paper}
}
function outcomeSplit(out){
 const a=eligible(out.rows),g=a.filter(r=>r.group==='基本信息与资料来源'),clinical=a.filter(r=>r.group!=='基本信息与资料来源');
 if(!g.length||!clinical.length)return '';
 function score(label,rows){
  const n=rows.filter(r=>r.status==='ok').length;
  return '<span>'+label+'<b>'+n+' / '+rows.length+'</b><span class="wj-progress" aria-hidden="true"><i style="width:'+100*n/rows.length+'%"></i></span>'+percent(n,rows.length)+'</span>'
 }
 return '<div class="wj-profile" aria-label="分项资料充分率">'+score('一般资料',g)+score('其余问诊',clinical)+
 '<small>已问不详 '+a.filter(r=>r.information==='unknown').length+'　·　未见资料 '+a.filter(r=>r.information==='absent').length+'　·　仅完整记录可判漏问</small></div>'
}
function decisionBlock(r){
 if(['document','skip'].includes(r.status))return '';
 const d=assessmentDecision(r);
 return '<dl class="wj-decision"><div><dt>护生提问</dt><dd>'+d.ask+'</dd></div><div><dt>取得资料</dt><dd>'+d.info+'</dd></div><div><dt>写入病历</dt><dd>'+d.paper+'</dd></div></dl>'
}
function stats(out){
 const z=counts(out.rows),n=eligible(out.rows).length;
 const pending=n>0&&z.review===n;
 const ring=n&&!pending?`<svg class="ratio-ring" viewBox="0 0 48 48" aria-hidden="true" fill="none"><circle cx="24" cy="24" r="19" stroke="#dce9f4" stroke-width="4.5"/><circle class="arc" cx="24" cy="24" r="19" pathLength="100" stroke-width="4.5" stroke="currentColor" stroke-dasharray="${100*z.ok/n} 100" stroke-linecap="round" transform="rotate(-90 24 24)"/><path d="M17 24l5 5 10-11" stroke="currentColor" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/></svg>`:'';
 const stat=(label,num,ic,cls,what,extra='')=>`<button class="stat ${cls}" title="查看${states[what]}的考点" ${act('status',what)}><span class="si">${cls==='ok'&&ring?ring:icon(ic)}</span><div class="stat-value"><div class="slab">${label}</div><div class="snum">${num}${extra}</div></div></button>`;
 return `<div class="stats">${stat('资料充分率',pending?'—':percent(z.ok,n),'mark','ok',pending?'review':'ok',pending?'<small>待复核</small>':'<small>'+z.ok+' / '+n+' 项</small>')}${stat('待澄清',z.partial,'clock','partial','partial','<small>项</small>')}${stat('待复核',z.review,'search','review','review','<small>项</small>')}${stat('确认漏问',z.miss,'alert','miss','miss','<small>项</small>')}</div>`
}
function resultsPage(){
 const s=cur();
 let html=head('结果可视化',caseLine(),picker()+(s?btn('export','导出结果','download','primary'):''));
 if(!s)return html+noResults();
 const out=analysis();
 if(!out.rows.length)return html+empty('尚未选择考点','请选择本次问诊要考查的项目。',btn('nav','问诊清单','clipboard','primary','form'));
 if(analysisTab==='paper')return html+paperView(out);
 if(analysisTab==='draft')return html+evidencedDraft(out);
 if(analysisTab==='compare')return html+comparison();
 if(analysisTab==='charts'&&!out.hybrid&&out.turns.length&&!wk().demo){
  const oral=eligible(out.rows),plan=p(),items=WenjiAI.interviewRubric(plan,wk().custom);
  const manual=out.rows.some(r=>r.reviewed);
  if(!manual&&items.length&&oral.every(r=>r.status==='review')){
   // No automatic decisions yet: show the parsed conversation rather than
   // implying the missing classifier has judged the learner's performance.
   const online=WenjiAI.main();
   const info=online?'确认脱敏后可使用 DeepSeek 逐项判读，也可以按清单人工复核。':
     '此处仅提供本机预览。可按清单人工复核，或前往问迹主站重新导入脱敏对话。';
   const warnings=out.warnings.filter(v=>v!==reviewHint(plan));
   return html+WenjiAI.banner(s,out)+(warnings.length?note(esc(warnings.join(' '))):'')+
    '<div class="chartgrid"><section class="panel" style="grid-column:1/-1"><div class="toolbar between wrap"><h2>已识别 '+out.turns.length+' 轮问答 · '+items.length+' 项待判读</h2>'+
    btn('phase','人工复核','lineList','soft','detail')+'</div><p>本机尚未得出可用结论，暂不计算充分率。'+info+'</p>'+
    '<div class="between wrap"><h3>问答预览</h3>'+btn('transcript','查看完整问答','speech','link')+'</div>'+
    out.turns.slice(0,3).map(t=>quote(t)).join('')+'</section></div>'
  }
 }
 if(out.warnings.length)html+=note(esc(out.warnings.join(' ')));
 if(analysisTab==='review')return html+contrast(out);
 if(analysisTab==='charts')html+=WenjiAI.banner(s,out)+stats(out)+outcomeSplit(out)+charts(out);
 if(analysisTab==='detail')html+=detailList(out);
 return html+`<div class="between wrap footnote"><span>${isSample(s)?esc(labelDesc(s.id))+' · ':''}充分率包含患者主动披露的资料。已问不详不作漏问。待复核项需人工确认，不作为考试成绩。</span>${btn('logic','查看统计口径','info','link')}</div>`
}
// Keep the original plain text, including newlines, for copy and TXT export.
function evidencedDraft(out){
 const rows=assessmentRows(out);
 const fields=new Map();
 for(const r of rows){
  if(!fields.has(r.row))fields.set(r.row,[]);
  fields.get(r.row).push(r);
 }
 const item=source=>'<span class="draft-line"><button class="draft-focus" '+(source.supplement?act('turn',source.evidence[0]):act('detail',source.id))+'>'+esc(source.name)+'</button><span>'+esc(recordPrefix(source)+recordText(source,out))+'</span><span class="turn-refs">'+source.evidence.map(n=>'<button class="draft-cite" aria-label="查看第 '+n+' 轮问答" '+act('turn',n)+'>第 '+n+' 轮</button>').join('')+'</span></span>';
 let section='',body='';
 for(const f of CATALOG.forms){
  if(!fields.has(f.id))continue;
  if(section!==f.section){
   section=f.section;body+='<strong class="draft-section">'+esc(section)+'</strong>'
  }
  body+='<b>'+esc(f.title)+'</b>'+fields.get(f.id).map(item).join('');
 }
 if(!body)body=empty('暂无可写入的问诊资料','请先核对问答原话，确认哪些考点的资料充分。',btn('phase','复核考点','lineList','soft','detail'));
 return `<section class="panel eval-draft"><div class="toolbar between wrap">
 <div><h2>护理入院评估草稿</h2><p>按本次问答整理，含评分以外的明确回答。点击轮次查看原话。</p></div>
 <div class="row wrap">${btn('draftCopy','复制草稿','copy','primary')+btn('draftTxt','下载 TXT','download')+btn('phase','病历打印','print','','paper')}</div></div>
 <pre id="draftBody" class="draft-plain" aria-hidden="true">${esc(draft())}</pre><div class="draft-fields">${body}</div>
 <div class="toolbar between wrap"><span class="muted">${rows.length} 项已采集资料 · 模拟教学</span>${btn('phase','对照病历','pages','link','review')}</div></section>`
}
function turnRefs(r){
 const refs=r.evidence.length?r.evidence:r.context;
 if(!refs.length)return '<span class="muted">—</span>';
 return '<div class="turn-refs">'+(!r.evidence.length?'<small>上下文</small>':'')+refs.map(n=>`<button class="btn num" ${act('turn',n)} aria-label="查看第 ${n} 轮${r.evidence.length?'问答证据':'相关上下文'}">${fmt(n)}</button>`).join('')+'</div>'
}
function detailList(out){
 const groups=[...new Set(out.rows.map(q=>q.group))];
 let filtered=out.rows.filter(r=>(!detailFilter||r.status===detailFilter)&&(!detailGroup||r.group===detailGroup));
 const c=counts(out.rows);
 const summary=[eligible(out.rows).length+' 项可评价',c.document?c.document+' 项查阅资料':'',c.skip?c.skip+' 项不计入':''].filter(Boolean).join(' · ');
 return `<section class="panel outcome-table checks"><div class="between toolbar wrap">
 <h3>考点明细 <small>${detailFilter||detailGroup?'已筛选 '+filtered.length+' / '+out.rows.length+' 项':summary}</small></h3>
 <div class="row wrap">${sel('detailGroup',[['','全部主题'],...groups.map(v=>[v,v])],detailGroup,'选择主题')}${sel('detailFilter',[['','全部状态'],...objectList(states).map(([id,name])=>[id,name+' '+c[id]])],detailFilter,'选择状态')}${btn('clearFilter','重置','','link')}</div></div>
 ${filtered.length?`<div class="scroll"><table><thead><tr><th>问诊细项</th><th>判定</th><th>采集内容或判定说明</th><th>证据轮次</th><th>复核</th></tr></thead><tbody>${filtered.map(r=>`<tr><td><button class="namebtn"${act('detail',r.id)}>${esc(r.name)}<small>${esc(r.code)} · ${esc(r.group)}</small></button></td><td>${chip(r.status)}<small class="wj-sub">${esc(assessmentDecision(r).info)}</small></td><td class="long">${esc(recordText(r,out)||r.reason)}</td><td data-label="证据轮次">${turnRefs(r)}</td><td>${btn('detail',r.reviewed?'已复核':'复核','','link',r.id)}</td></tr>`).join('')}</tbody></table></div>`:empty('没有符合条件的细项','可切换主题或判定状态。',btn('clearFilter','查看全部'))}</section>`
}
function comparison(){
 const sessions=included(),data=sessions.map(analysis),array=data[0].rows;
 const mapped=data.map(o=>new Map(o.rows.map(r=>[r.id,r.status])));
 const changed=new Set(array.filter(r=>mapped.some(m=>m.get(r.id)!==r.status)).map(r=>r.id));
 // The grid is redrawn when a cell is opened or a judgement is saved.
 // Keep the filter in this comparison only, never across plans.
 const keepFilter=$('app').querySelector?.('.matrix .differences-only:checked')?.dataset?.plan===activeId;
 const toggle=changed.size?'<label class="check"><input type="checkbox" class="differences-only" data-plan="'+esc(activeId)+'"'+(keepFilter?' checked':'')+'>仅看不同判定（'+changed.size+'）</label>':sessions.length>1?'<span class="muted">各项判定均相同</span>':'';
 return `<section class="panel outcome-table matrix"><div class="toolbar between wrap"><h3>记录对比 <small>${sessions.length} 份记录</small></h3>${toggle}<div>${btn('nav','调整范围','filter','link','data')}</div></div><div class="scroll"><table class="compare"><thead><tr><th>评估项目</th>${sessions.map(s=>`<th class="${s.id===cur().id?'matrix-current':''}"><button class="namebtn"${act('viewResult',s.id)}>${esc(s.title)}<small>${s.id===cur().id?'当前 · ':''}${turnLen(s)} 轮 · ${isSample(s)?'内置模拟':'导入文本'}</small></button></th>`).join('')}</tr></thead><tbody>
 <tr><th>资料充分率</th>${data.map(o=>{let c=counts(o.rows),n=eligible(o.rows).length;return `<td><div class="matrix-score"><b>${n&&c.review===n?'待复核':percent(c.ok,n)}</b><small>${c.ok} / ${n} 项</small></div><div class="meter"><i style="width:${n?100*c.ok/n:0}%"></i></div></td>`}).join('')}</tr>
 ${array.map(r=>`<tr class="${changed.has(r.id)?'different':'identical'}"><td>${esc(r.name)}</td>${mapped.map((statuses,i)=>{return `<td><button ${act('matrix',i+'|'+r.id)}>${chip(statuses.get(r.id))}</button></td>`}).join('')}</tr>`).join('')}</tbody></table></div></section>${note('点击判定可回查原话。各列按实际触发的考点计算充分率，脚本间差异不能说明教学效果。')}`
}
function contrast(out){
 return `<section class="panel outcome-table crosscheck"><div class="between wrap toolbar"><h3>病历对照</h3>${btn('actual','采集草稿','file','soft')}</div><div class="scroll"><table><thead><tr><th>问诊要点</th><th>病例预设资料</th><th>实际采集</th><th>反馈</th></tr></thead><tbody>${out.rows.map(r=>{let c=S.state(p(),r.id);return `<tr><td><button class="namebtn" ${act('detail',r.id)}>${esc(r.name)}<small>${esc(S.rowText(c))}</small></button></td><td class="long" data-label="病例预设">${esc(c.value||'尚未设定')}</td><td class="long" data-label="实际采集">${esc(recordText(r,out)||'—')}${r.evidence.length?turnRefs(r):''}</td><td><button class="eval-evidence" ${act('detail',r.id)} aria-label="回查${esc(r.name)}，${esc(states[r.status])}">${chip(r.status)}${icon('chevron')}</button></td></tr>`}).join('')}</tbody></table></div></section>${note('病例预设只用于教学对照。病历草稿仅采用本次有问答证据且资料充分的考点。')}`
}
function quote(t,loc=''){
 return `<div class="quote outcome-quote"><div class="between"><button ${act('turn',t.id)} class="link">第 ${t.id} 轮</button><span class="muted">${esc(loc)}</span></div><p><b>护生</b>${esc(t.q||'（无对应提问）')}</p><p><b>${esc(t.role)}</b>${esc(t.a||'（未记录回答）')}</p></div>`
}
function showDetail(id){
 const out=analysis(),r=out.rows.find(d=>d.id===id);if(!r)return;
 const c=S.state(p(),id),manual=cur().manual[id],ids=uniq([...r.evidence,...r.context]).sort((a,b)=>a-b);
 const snip=ids.map(i=>quote(out.turns[i-1],r.evidence.includes(i)?'直接证据':'相关上下文')).join('');
 const question=wk().custom[id]?.ask||r.hint;
 const editable=r.status!=='document'&&r.mode!=='closed';
 modal(r.name,`<div class="between">${chip(r.status)}<span class="muted">${esc(r.code)} · ${esc(S.rowText(c))}</span></div>
 ${decisionBlock(r)}${WenjiAI.detail(r)}<h4>判定说明</h4><p>${esc(r.reason)}</p>${r.value?`<div class="callout">${esc(recordText(r,out))}</div>`:''}
 ${r.minimum?`<h4>最低信息要求</h4><p>${esc(r.minimum)}</p>`:''}
 ${question&&!['ok','skip','document'].includes(r.status)?`<h4>补问或核对建议</h4><p>${esc(question)}</p>`:''}
 <div class="between"><h4>问答依据</h4>${btn('transcript','查看全部原话','','link')}</div>${snip||'<p class="muted">尚无可直接关联的原话。</p>'}
 ${editable?`<div class="manual"><h3>人工复核</h3><label>复核结论${sel('judgement',[['','沿用初判'],...objectList(states).filter(([k])=>k!=='document')],manual?.status||'','复核结论','wide')}</label><label>关联问答${sel('judgeTurn',[[0,'暂不指定'],...out.turns.map(t=>[t.id,'第 '+t.id+' 轮 · '+cut(t.q+' '+t.a,34)])],manual?.turn??r.evidence[0]??0,'原文证据','wide')}</label><label>复核说明<textarea rows="2" id="judgeNote" maxlength="2000" placeholder="确认漏问时请记录理由">${esc(manual?.note||'')}</textarea></label><div id="feedbackErr" role="alert"></div></div>`:''}`,btn('edit','编辑考点','pen','',id)+(editable?btn('judge','应用复核','check','primary',id):btn('close','关闭')),'drawer')
}
function showTurn(n){
 let out=analysis(),t=out.turns[n-1];if(!t)return;
 const items=out.rows.filter(r=>r.evidence.includes(n)||r.context.includes(n));
 modal('第 '+n+' 轮问答',quote(t,'共 '+out.turns.length+' 轮')+'<h4>关联考点</h4>'+(items.map(r=>`<button class="related" ${act('detail',r.id)}><span>${esc(r.name)}<small>${r.evidence.includes(n)?'直接证据':'相关上下文'}</small></span>${chip(r.status)}</button>`).join('')||'<p>本轮暂无已关联考点。</p>'),(n>1?btn('turn','上一轮','','',n-1):'')+(n<out.turns.length?btn('turn','下一轮','','',n+1):'')+btn('transcript','全部问答','','primary'),'drawer')
}
function showText(s){
 modal(s.title+' · 问诊原文',search('turnSearch','','按关键词筛选问答')+'<div id="turns"></div>',btn('rawSave','下载原文','download','',s.id)+(s.included?btn('viewResult','查看结果','chart','primary',s.id):''),'drawer');
 $('turnSearch').oninput=()=>{const k=$('turnSearch').value.trim();$('turns').innerHTML=Transcript.parseText(s.raw).turns.filter(t=>(t.q+t.a).includes(k)).map(t=>quote(t).replace('data-a="turn"','data-a="selectTurn" data-sid="'+esc(s.id)+'"')).join('')||'<p>无匹配话轮</p>'};$('turnSearch').oninput()
}

function draft(){
 if(!cur())return '请在问诊记录页纳入记录后生成。';
 const current=analysis(),list=assessmentRows(current);
 const reg=paperEntries(current).registered?registrationText(p()):'';
 let lines=['护理入院评估 · 模拟教学草稿',...(reg?['登记资料（直接提供）',reg,'']:[]),
 ...(current.objective?.length?['本次请求取得的客观资料',...current.objective.map(o=>o.text),'']:[]),
 '以下仅列本次问答有原话支持的资料，含未计分的回答，需人工复核。',''];
 for(let sec of uniq(CATALOG.forms.map(x=>x.section))){
 const fields=CATALOG.forms.filter(x=>x.section===sec&&list.some(r=>r.row===x.id));if(!fields.length)continue;
 lines.push(sec);
 for(const f of fields)lines.push(f.title,...list.filter(r=>r.row===f.id).map(r=>'  '+r.name+'　'+recordPrefix(r)+recordText(r,current)+'〔第 '+r.evidence.join('、')+' 轮〕'));
 lines.push('');
 }
 if(!list.length)lines.push('当前没有可写入的问诊资料。');
 return lines.join('\n')
}
function documentText(){
 if(docTab==='actual')return draft();
 if(docTab==='summary')return candidateSummary(p());
 const text=docTab==='scribe'?S.scribe(p(),cur()?.raw||''):S[docTab](p());
 if(!['collection','author'].includes(docTab))return text;
 const custom=S.active(p()).filter(c=>c.exam&&wk().custom[c.id]);
 return text+(custom.length?'\n\n自订清单条目与建议问法\n'+custom.map(c=>c.code+'　'+rowName(c)+'　'+(wk().custom[c.id].ask||'')).join('\n'):'')
}
function docsPage(){
 const label=docs.find(i=>i[0]===docTab)[1],post=docTab==='actual'||docTab==='scribe';
 const directory=docs.map(([id,name],i)=>(i===0?'<h3>病历编制</h3>':i===5?'<h3>问诊后整理</h3>':'')+
  '<button '+act('doc',id)+' class="btn '+(docTab===id?'active':'')+'" aria-pressed="'+(docTab===id)+'">'+icon(['speech','user','list','pen','clipboard','file','pages'][i])+esc(name)+'</button>').join('');
 const hint={summary:'只将本页发给考生。教学用病史、查体结果和教师判断依据保留在后台。',actual:'只列出实际问答中采集到的资料，保留患者主动披露的信息。',scribe:'如有问诊原文，请在复制前核对脱敏情况。',reference:'按病例设置生成，供教师核对。请勿用作学生实际采集的病历。',author:'按当前设置生成，使用前请复核病例事实和披露方式。',collection:'按当前问诊清单生成，使用前请核对考点。'};
 return head('提示词设置',caseLine(),(post?picker():'')+btn('copy',docTab==='patient'?'复制后台指令':docTab==='summary'?'复制考生摘要':'复制内容','copy','primary')+btn('txt','下载 TXT','download'))+
 `${docTab==='patient'?personaPanel():''}<div class="panel docwrap"><div class="doctabs" role="group" aria-label="文档类型">${directory}</div>
 <article><div class="between wrap doc-heading"><h2>${label}</h2>${sel('documentKind',docs,docTab,'文档类型','doc-picker')}${btn('nav','导入问诊文本','upload','soft','data')}</div>
 ${docTab==='patient'?scenario.strip()+authorChecks()+'<p class="hx-private">仅粘贴到 AISP 的隐藏角色指令栏。给考生请单独复制“考生摘要”。'+(p().teaching?.mode==='practice'?'导回问诊时保留【练习提示】标记，系统会跳过示范问句。':'')+'</p>':'<p class="doc-caption">'+hint[docTab]+'</p>'}<pre id="documentText">${documentText().split('\n').map(line=>/^[一二三四五六七八九十]+、|^(开场白|分项披露规则|记录范围|填写规则|本次病例配置|本次问诊原文|病历结构)$/.test(line)?'<strong>'+esc(line)+'</strong>':esc(line)).join('\n')}</pre></article></div>`
}
function referencePage(){
 const refs=[['护理临床判断','Tanner，2006','结合患者线索、护生回应和后续追问开展反思。','10.3928/01484834-20060601-04'],['形成性反馈','Hattie 与 Timperley，2007','对照目标、现有资料和下一步可以怎样问。','10.3102/003465430298487'],['信息可视化任务分类','Shneiderman，1996','从全局分布进入主题，筛选考点，再按需回查原话。','10.1109/VL.1996.545307'],['虚拟患者学习分析','Furlan 等，2022，图 3','借鉴多轴展示方式。这里按主题计算充分率，不计算雷达面积。','10.2196/24372'],['门诊活动网络','Kocaballi 等，2019，图 4','借鉴网络表示方法。此处连线表示问诊、主题与考点的归属关系。','10.1093/jamia/ocz046'],['问诊反馈与原文核对','Liu 等，2025','用逐条反馈支持证据复核。','10.2196/73419']];
 modal('设计依据与统计口径',note('资料充分率＝有充分问答证据的细项数 ÷ 可评价问诊细项数。包含患者主动提供的信息。若所有可评价项均待复核，暂不显示比率。未开放、未触发、暂不可评和查阅资料项不进入分母。')+
 '<h4>结果如何判读</h4><p>资料充分程度仅描述本次信息采集。待澄清表示有提问或信息但不完整，待复核表示需教师回看，只有完整记录可判漏问，教师可修订模型结论。问答记录中同一项只计一次。</p><p>网络中的虚线提示待核对或已确认的缺口。线长不表示因果、强度或先后顺序。少于三个或超过八个主题时，雷达图切换为条形图。</p><h4>清单与病例</h4><p>系统以护理入院问诊清单为基础，按专科和病例配置考点。当前目录有 '+N.ordered.length+' 个专科、'+CATALOG.cases.length+' 个模拟病例。各专科可自动判读的范围不同。</p><p>预设病例按内置规则核对一般资料。已配置专科规则的病例结合提问、回答和陈述者判读，其余考点由教师核对。主站管理员确认开启模型判读后，模型依据当前清单与问答判定。本机核验编号、来源、原话与轮次，并计算资料充分率。教师复核优先。</p><h4>理论依据与研究先例</h4>'+refs.map(([title,au,desc,doi])=>`<div class="ref"><a target="_blank" rel="noopener noreferrer" href="https://doi.org/${doi}">${title} · ${au}</a><p>${desc}</p></div>`).join('')+`<details><summary>教学使用与复核建议</summary>${ruleSheet.map(q=>'<p><b>'+esc(q.name)+'</b>　'+esc(q.text)+'</p>').join('')}</details>`,btn('close','关闭','','primary'),'drawer')
}
function filesDialog(){
 const group=(title,buttons)=>'<section><h3>'+title+'</h3><div class="file-actions">'+buttons+'</div></section>';
 modal('方案与文件',`<p class="file-status">${icon('archive')}${esc(localArchive.message())}</p>
 ${group('打开与管理',btn('load','打开方案 JSON','folder')+btn('localData','本地数据管理','archive')+
 btn('plans','切换已打开的方案','swap')+btn('catalogTools','病例库管理','grid'))}
 ${group('当前方案',btn('bundle','导出完整方案','download')+btn('planOnly','仅导出病例配置','clipboard')+
 btn('newCaseFile','导出标准病例','file')+btn('clone','创建无记录的副本','copy')+
 btn('settings','病例设置','settings')+btn('demo','查看教学示例','chart')+
 (online&&typeof adminUI!=='undefined'&&adminUI.editorTools?.()||''))}
 <p class="file-note">换设备或备份时，请导出完整方案。文件含问诊原文、已排除的记录和复核意见和已保存的模型判读，请妥善保管。仅导出病例配置时，不含问诊记录、自定义显示名称和建议问法。</p>`,'','workspace-files')
}
function outputDialog(){
 modal('导出结果',`<p class="file-status">${icon('speech')}${esc(sessionText(cur()))}</p>
 <h3>教学反馈与打印</h3>
 <div class="file-actions">${btn('feedback','反馈网页','chart')}${btn('report','打印评价报告','print')}${btn('phase','打印评估单','file','','paper')}</div>
 <h3>明细与原文</h3>
 <div class="file-actions">${btn('csv','本次考点 CSV','list')}${btn('csvall','全部已纳入 CSV','grid')}${btn('rawSave','本次原文 TXT','speech','',cur().id)}</div>
 <p class="file-note">反馈网页不含问答原文。打印时可另存为 PDF。评价报告、评估单和 CSV 可能包含问诊资料或复核意见，请在分享前核对。</p>`,'','workspace-files')
}
function resultCsv(all){
 let a=[['病例','记录','来源','完整性','考点编号','细项ID','主题','考点','判定','采集资料','判定依据','证据轮次','相关话轮','可评价','已人工复核','模板编号','模板版本','清单版本','规则版本','问迹版本','提问方式','提问轮次','资料获取','病历采纳']];
 for(const s of all?included():[cur()]){const out=analysis(s);for(const r of out.rows)a.push([stageLabel(),s.title,isSample(s)?'模拟':'导入',s.complete?'完整':'片段',r.code,r.id,r.group,r.name,states[r.status],recordText(r,out),r.reason,r.evidence.join('、'),r.context.join('、'),eligible([r]).length?'是':'否',r.reviewed?'是':'否',...Object.values(recordVersions(p())),assessmentDecision(r).ask,(r.askedTurns||[]).join('、'),assessmentDecision(r).info,assessmentDecision(r).paper])}
 csv(stageLabel()+(all?'_纳入记录':'_'+cur().title)+'_逐项判定',a)
}
function decodePlan(data){
 if(data?.versions&&(![RULES_VERSION,'clinical-20261229-r4','clinical-20261228-r3','clinical-20261227-r2','clinical-20261227','copd-20261226','copd-20261227'].includes(data.versions.rules)||data.versions.checklist!==LIST_VERSION))throw Error('清单或规则版本不一致，请用保存该方案的问迹版本复核。');
 let full=data.schema==='nursing-lab/1',v=full?data.p:data,pp=S.validateImport(v),w=makeWork(pp);
 if(full){
 w.evaluationOnly=data.evaluationOnly===true;w.trial=!!data.trial;w.infoConfirmed=data.infoConfirmed===true;
 const samples=pp.kind==='copd'?makeWork(pp,false,true).sessions:[];
 if(!Array.isArray(data.sessions))throw Error('缺少问诊记录。');
 w.sessions=data.sessions.map((s,i)=>{
 if(typeof s.raw!=='string'||typeof s.title!=='string')throw Error('记录格式有误');
 const parsed=Transcript.parseText(s.raw);
 let re=samples.find(t=>t.id===s.id&&t.raw===s.raw),q=initSession(re?.id||(/^u[A-Za-z0-9-]{1,90}$/.test(String(s.id))?String(s.id):'u'+newKey()),s.title.slice(0,64),s.raw,s.complete===true&&!parsed.ambiguous);
 q.included=s.included!==false;if(s.external===true)q.external=true;
 for(const [key,x] of Object.entries(s.manual||{}))if(S.bank(pp).byId.has(key)&&x&&typeof x.note==='string'&&['ok','review','partial','skip','miss'].includes(x.status))q.manual[key]={turn:Number(x.turn)||0,status:x.status,note:x.note.slice(0,2000)};
 if(s.hybrid)WenjiAI.restore(q,s.hybrid);
 analyze(pp,q);return q
 });
 if(new Set(w.sessions.map(s=>s.id)).size!==w.sessions.length)throw Error('重复的记录编号。');
 w.sid=w.sessions[data.sessions.findIndex(s=>s.id===data.sid)]?.id||'';
 for(let [key,x] of Object.entries(data.custom||{}))if(S.bank(pp).byId.has(key)&&x)w.custom[key]={name:String(x.name||'').slice(0,90),ask:String(x.ask||'').slice(0,2000)}
 }
 w.demo=w.sessions.length>0&&w.sessions.every(isSample);
 if(w.sessions.some(isSample)&&!w.demo)for(const r of w.sessions)if(isSample(r))r.included=false;
 return w
}
function loadPlan(data){
 if(data?.schema===CASE_SPEC){stageDefinitions([data]);return}
 const w=decodePlan(data);w.infoConfirmed=false;
 const id='draft-'+newKey();spaces.set(id,w);markSaved(w);
 if(lastLoadPage==='data')rememberRatings(id,w.sessions);
 caseChange(id,lastLoadPage==='data'?(w.sessions.some(s=>s.included)?'results':'data'):'info');inform('已独立打开，原方案保留。')
}
