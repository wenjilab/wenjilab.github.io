// Merge into an independent copy. No patient facts leave this browser.
function withChecklist(target,raw){
 const list=copyObj(validateChecklist(raw)),plan=copyObj(target.p),custom=copyObj(target.custom);
 const selectedBank=S.bank(plan),previous=plan.lists||[],lists=previous.filter(l=>l.id!==list.id);
 const prior=previous.find(l=>l.id===list.id);
 lists.push(list);checklistExtensions(lists);
 // The COPD bank expands some mother-list codes and combines H03.05 with H01.04.
 // Never copy a general label or threshold over distinct specialty fields.
 function fieldIds(code){
  if(plan.kind==='copd'&&code==='H03.05')return ['limit'];
  if(EXTRA_CODE.test(code)||selectedBank.byId.has(code))return [code];
  return selectedBank.items.filter(item=>item.code===code).map(item=>item.id)
 }
 // Clear only settings still equal to the older checklist. Preserve
 // independent case-specific edits and unrelated specialty thresholds.
 for(const old of prior?.items||[]){
  const next=list.items.find(x=>x.code===old.code);
  if(!next)continue;
  const base=S.basics.get(old.code);
  for(const id of fieldIds(old.code)){
   const a=plan.entries[id];
   if(!a)continue;
   for(const k of ['minimum','cue','when'])if(old[k]&&!next[k]&&a[k]===old[k])delete a[k];
   if(base&&old.row!==base.rows[0]&&next.row===base.rows[0]&&a.row===old.row)delete a.row;
   if(base&&old.source!==base.source&&next.source===base.source&&a.source===old.source){delete a.source;delete a.mode}
   if(base&&old.mode!==next.mode&&a.mode===old.mode&&next.mode===(base.source==='patient'?'direct':base.source))delete a.mode;
   const x=custom[id];
   if(x){
    if(base&&old.name!==base.name&&next.name===base.name&&x.name===old.name)x.name=S.state(plan,id)?.name||base.name;
    if(old.ask&&!next.ask&&x.ask===old.ask)x.ask=hints[id]||'';
    if(x.name===S.state(plan,id)?.name&&(!x.ask||x.ask===hints[id]))delete custom[id]
   }
  }
 }
 const chosen=new Set(lists.flatMap(l=>l.items.flatMap(x=>fieldIds(x.code))));
 for(const old of prior?.items||[]){
  for(const id of fieldIds(old.code)){
   if(chosen.has(id))continue;
   if(EXTRA_CODE.test(id)){delete plan.entries[id];delete custom[id]}
   else if(selectedBank.byId.has(id))S.setExam(plan,id,false)
  }
 }
 plan.lists=lists;
 const edits=new Map(),modeFor=source=>source==='patient'?'direct':source;
 for(const r of list.items){
  const base=S.basics.get(r.code),ids=fieldIds(r.code);
  if(!ids.length)throw Error('当前病历缺少对应条目 '+r.code+'，请核对清单编号。');
  const defaultMode=base&&modeFor(base.source);
  const changedName=!base||base.name!==r.name;
  const changedSource=!base||base.source!==r.source;
  const changedMode=changedSource||r.mode!==defaultMode;
  const changedRow=!base||base.rows[0]!==r.row;
  if(ids.length>1&&(changedName||changedSource||changedMode||changedRow||r.minimum||r.when||r.cue||r.ask)){
   throw Error(r.code+' 在该病例对应多个专科细项。请保留母表默认值，套用后逐项修改，或新建独立考点。')
  }
  for(const id of ids){
   const c=S.state(plan,id);
   if(!c)throw Error('未找到对应的病历条目 '+r.code);
   const caregiver=S.definition(plan)?.reporter==='family'&&c.source==='patient'&&!plan.entries[id]?.source;
   const source=changedSource?r.source:caregiver?'family':c.source;
   if(c.item.source==='document'&&source!=='document')throw Error(r.code+' 仅支持查阅资料，请核对来源。');
   const patch={exam:true};
   if(changedSource||caregiver)patch.source=source;
   if(changedMode){
    if(!S.possibleModes(plan,source).includes(r.mode))throw Error(r.code+' 的披露时机与该病例的陈述者不符。');
    patch.mode=r.mode
   }else if(c.mode==='closed')patch.mode=source==='patient'&&(c.when||r.when)?'follow':modeFor(source);
   if(changedRow)patch.row=r.row;
   for(const field of ['when','cue','minimum'])if(r[field]||!base)patch[field]=r[field];
   const override=changedName||r.ask?{name:changedName?r.name:(custom[id]?.name||c.name),ask:r.ask||custom[id]?.ask||hints[id]||''}:null;
   if(edits.has(id)){
    const old=edits.get(id);
    if(override&&old.override&&stableText(override)!==stableText(old.override)||
       Object.keys(patch).some(k=>Object.hasOwn(old.patch,k)&&old.patch[k]!==patch[k]))
     throw Error('编号 '+r.code+' 与同一专科考点的设置冲突，请核对后再应用。')
   }
   edits.set(id,{patch,override});S.write(plan,id,patch);
   if(override)custom[id]=override
  }
 }
 plan.id=newKey();plan.title=(plan.title.replace(/^副本 · /,'')+' · '+list.name).slice(0,100);
 const created=makeWork(plan);created.custom=custom;return created
}
const adminUI=(()=>{
 const git='https://github.com/wenjilab/wenjilab.github.io';
 const actions=git+'/actions/workflows/pages.yml';
 const link=(url,name)=>'<a class="wa-link" target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+name+icon('arrowRight')+'</a>';
 const button=(id,label,style='',value='')=>'<button type="button" class="wa-btn '+style+'" data-wa="'+id+'" data-wval="'+esc(value)+'">'+esc(label)+'</button>';
 // Dashboard data lives only in the active view. Detached reports never update a new session.
 const reportTabs={overview:'数据总览',visits:'访问与登录',interviews:'问诊统计',usage:'模型用量'};
 const menu={...reportTabs,cases:'病例模板',groups:'病例分组',drafts:'云端草稿',lists:'问诊清单库',history:'修订与发布',models:'模型管理',account:'登录与安全'};
 const menuGroups=[['使用分析',Object.keys(reportTabs)],['教学内容',['cases','groups','drafts','lists','history']],['系统设置',['models','account']]];
 const symbols={overview:'grid',visits:'family',interviews:'speech',usage:'chart',cases:'book',groups:'folder',drafts:'save',lists:'clipboard',history:'clock',models:'sliders',account:'user'};
 let days=7,metricScope='all',metricPage=1;
 function filters(data){
  if(!data.scope)return '';
  const buttons=[['all','全部'],['regular','日常使用'],['test','模拟测试']].map(([code,label])=>
   '<button type="button" data-wa="source" data-wval="'+code+'" aria-pressed="'+(code===metricScope)+'">'+label+'</button>').join('');
  const note=tab==='usage'?'模拟测试仅含通过主站发起的专项批次。':tab==='visits'?'来源筛选仅用于访问记录。用户和管理员的成功登录单独计数。':
   '访问和问诊按上报时的标记分类。专项模型调用按测试批次分类。';
  return '<div class="wd-segment"><div class="wd-days" role="group" aria-label="数据来源">'+buttons+'</div><small>'+note+'</small></div>'
 }
 function pager(data,total){
  const page=data.page||1,n=Math.max(1,Math.ceil(total/(data.pageSize||100)));
  return n<=1&&page===1?'':'<div class="wd-pagination">'+(page>1?button('detailPage','上一页','',Math.min(page-1,n)):'')+
   '<span>第 '+page+' / '+n+' 页 · 共 '+amount(total)+' 条</span>'+(page<n?button('detailPage','下一页','',page+1):'')+'</div>'
 }
 function navigation(){
  const links=menuGroups.map(([title,tabs])=>'<div class="wd-group"><strong>'+title+'</strong>'+tabs.map(k=>
   '<button type="button" data-wa="tab" data-wval="'+k+'" aria-current="'+(tab===k?'page':'false')+'">'+icon(symbols[k])+menu[k]+'</button>').join('')+'</div>').join('');
  return '<aside class="wd-side"><div class="wd-logo"><img src="'+brandCompact+'" alt="问迹"><b>管理中心</b></div>'+
   '<div class="wd-links" role="navigation" aria-label="管理中心">'+links+'</div>'+
   '<div class="wd-version">问迹教学管理　v'+esc(APP_VERSION)+'</div></aside>'
 }
 function adminHeader(){
  return '<header class="wd-top"><button type="button" data-wa="back">'+icon('arrowRight')+'返回工作台</button>'+
   '<div class="wa-space"></div><div class="wd-account">'+icon('user')+'<b>'+esc(account.name)+'</b>'+
   '<span>'+esc(account.uid)+' · '+(account.role==='super'?'超级管理员':'病例维护')+'</span></div>'+button('out','退出登录','wa-plain')+'</header>'
 }
 const amount=x=>Number.isFinite(x)?x.toLocaleString('zh-CN'):'—';
 const cost=x=>Number.isFinite(x)?'¥'+x.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
 const timestamp=new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
 const stamp=x=>Number.isFinite(x)&&x>0&&x<8640000000000?timestamp.format(x*1000):'—';
 function duration(value){
  if(!Number.isFinite(value))return '—';
  const n=Math.round(value);
  return (n>=3600?Math.floor(n/3600)+'时':'')+(n>=60?Math.floor(n/60)%60+'分':'')+(n%60)+'秒'
 }
 const metric=(label,value,detail,glyph,dest='')=>{
  const tag=dest?'button':'div';
  return '<'+tag+(dest?' type="button" data-wa="shortcut" data-wval="'+dest+'"':'')+' class="wd-stat">'+
    '<span>'+label+icon(glyph)+'</span><strong>'+esc(value)+'</strong><small>'+esc(detail)+'</small></'+tag+'>'
 };
 const shortcut=(key,label)=>button('shortcut',label,'wa-plain',key);
 function tools(){
  return '<div class="wd-tools">'+[['cases','编辑病例模板',published.cases.length+' 个共享病例'],['lists','更新问诊清单','支持 Excel 导入导出'],['history','查看修改记录','病例与清单的历史版本'],['models','管理模型','模型选择与预算设置']].map(([key,label,note])=>
   '<button type="button" data-wa="shortcut" data-wval="'+key+'">'+icon(symbols[key])+'<span>'+label+'<small>'+note+'</small></span>'+icon('chevron')+'</button>').join('')+'</div>'
 }
 const empty=text=>'<div class="wd-empty">'+icon('chart')+esc(text)+'</div>';
 const head=(title,action='')=>'<div class="wd-label"><h2>'+title+'</h2>'+action+'</div>';
 function trend(title,daily,key,label,other,second){
  const legend='<div class="wd-legend"><span><i></i>'+label+'</span><span><i></i>'+second+'</span></div>';
  const max=Math.max(0,...daily.flatMap(r=>[r[key],r[other]]));
  const ticks=Math.min(max,4);
  const scale=ticks?Math.ceil(max/ticks)*ticks:0;
  const bars=daily.map((row,i)=>{
   const date=esc(row.date),show=daily.length<10||i===daily.length-1||i%6===0;
   const text=date+'　'+label+' '+amount(row[key])+' · '+second+' '+amount(row[other]);
   const bar=k=>'<i style="height:'+(scale>0&&Number.isFinite(row[k])?Math.max(0,100*row[k]/scale):0)+'%"></i>';
   return '<div tabindex="0" class="wd-column" role="img" aria-label="'+text+'">'+bar(key)+bar(other)+
    (show?'<small>'+date.slice(5).replace('-','/')+'</small>':'')+
    '<span aria-hidden="true" class="wd-tip" style="--wd-pos:'+100*i/Math.max(1,daily.length-1)+'%">'+date+'<br>'+label+'　'+amount(row[key])+'<br>'+second+'　'+amount(row[other])+'</span></div>'
  }).join('');
  return '<section class="wa-box wd-trend">'+head(title,legend)+(max>0?'<div class="wd-plot">'+
   Array.from({length:ticks+1},(_,i)=>'<div class="wd-grid" style="bottom:'+i*100/ticks+'%"><span>'+amount(i*scale/ticks)+'</span></div>').join('')+
   '<div class="wd-columns">'+bars+'</div></div>':empty('所选时段暂无记录'))+'</section>'
 }
 const statusKeys=['ok','partial','review','miss'];
 function breakdown(s){
  let at=0;
  const hues=['#23877e','#e2ab55','#6286bf','#ba6873'];
  const rows=statusKeys.map((k,i)=>'<li><i style="background:'+hues[i]+'"></i>'+states[k]+'<b>'+amount(s[k])+'</b></li>').join('');
  const fill=s.total?statusKeys.map((k,i)=>{
   const start=at;at+=s[k]*100/s.total;
   return hues[i]+' '+start+'% '+at+'%'
  }).join(','):'';
  return '<section class="wa-box wd-breakdown">'+head('问诊要点分布',tab==='overview'?shortcut('interviews','查看详情'):'')+
    (s.total?'<div class="wd-distribution"><div class="wd-ring" style="background:conic-gradient('+fill+')"><div><strong>'+amount(s.total)+'</strong><small>要点总数</small></div></div><ul>'+rows+'</ul></div>':empty('所选时段暂无问诊要点'))+'</section>'
 }
 function table(title,labels,rows,note='',action=''){
  return '<section class="wa-box wd-table">'+head(title,action)+(note?'<p>'+note+'</p>':'')+
   (!rows.length?empty('所选时段暂无记录'):'<div class="wd-scroll" tabindex="0" role="region" aria-label="'+title+'"><table aria-label="'+title+'"><thead><tr>'+labels.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+
   rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>')+'</section>'
 }
 const stats=(...cards)=>'<div class="wd-stats">'+cards.join('')+'</div>';
 const pair=(left,right)=>'<div class="wd-pair">'+left+right+'</div>';
 const visitorNote='主站打开即记录，独立访客按浏览器去重。前台停留无需点击，切到后台暂停。短时访问可能显示 0 秒，缺失的旧记录显示“—”。';
 const interviewNote='仅汇总自愿上报的问诊评价次数与要点计数，不含问诊原文、患者信息或个人评分。';
 const modelNote='调用次数含失败请求，不含处理中请求。费用按本地价表估算，失败请求可能计入预留金额。实际费用以百炼账单为准。';
 function overview(data){
  const s=data.summary;
  return stats(
   metric('独立访客',amount(s.visitors),'浏览量 '+amount(s.views),'family','visits'),
   metric('访问次数',amount(s.visits),'平均停留 '+duration(s.avgSeconds),'clock','visits'),
   metric('问诊评价',amount(s.interviews),'问答轮次 '+amount(s.turns)+(s.testInterviews?' · 模拟 '+amount(s.testInterviews)+' 份':''),'speech','interviews'),
   metric('模型调用',amount(s.aiCalls),'预估费用 '+cost(s.aiCost),'graph','usage'))+
   pair(trend('访问趋势',data.daily,'visitors','独立访客','visits','访问次数'),breakdown(s))+
   tools()+'<div class="wd-footnote">'+icon('info')+'<span>'+visitorNote+' 问诊仅含自愿上报的评价摘要。</span></div>'
 }
 function visits(data){
  const s=data.summary;
  const method=x=>x==='github'?'GitHub 验证':x==='password'?'账号密码':x==='guest'?'访客':'—';
  const pageName=x=>({home:'首页',cases:'病历编制',evaluate:'问诊评价',admin:'管理中心'})[x]||'其他';
  const access=data.fullIp?button('mask','隐藏完整 IP'):canReveal()?button('reveal','查看完整 IP'):'';
  return stats(metric('独立访客',amount(s.visitors),'页面浏览 '+amount(s.views)+' 次','family'),
   metric('访问次数',amount(s.visits),'按访问会话计数','activity'),
   metric('平均停留',duration(s.avgSeconds),'有效会话 '+amount(s.timed)+' · 累计 '+duration(s.seconds),'clock'),
   metric('成功登录',amount(s.logins),'用户和管理员','user'))+
   '<div class="wd-info"><span>来源 IP 保留 7 天，过期或未采集时显示“—”。'+(canReveal()?'切换页面后恢复脱敏。':'仅通过 GitHub 验证的超级管理员可查看完整 IP。')+'</span>'+access+'</div>'+
   table('访问明细',['访问时间','最后上报','最近页面','来源 IP','登录方式','账号','浏览量','前台停留'],
    data.visits.map(r=>[stamp(r.at),stamp(r.last),pageName(r.route)+(r.test?' · 测试':''),r.ip,method(r.method),r.uid||'—',amount(r.views),duration(r.seconds)]),visitorNote)+
   table('登录记录',['登录时间','账号','登录方式','来源 IP'],data.logins.map(r=>[stamp(r.at),r.uid,method(r.method),r.ip]),'成功登录单独记录。两表按时间倒序，每页分别展示最多 100 条。')+pager(data,Math.max(s.visits,s.logins))
 }
 function compareAssessment(s){
  if(!s.initial||!s.interviews)return '';
  const series=(label,r)=>'<div class="wd-measure"><b>'+label+'</b><span>'+amount(r.ok)+' / '+amount(r.total)+' 充分</span>'+
   '<strong>'+(r.total?(100*r.ok/r.total).toFixed(1)+'%':'—')+'</strong></div>'+
   '<div class="wd-progress" aria-hidden="true"><i style="width:'+(r.total?100*r.ok/r.total:0)+'%"></i></div>';
  return pair('<section class="wa-box wd-depth">'+head('初评与最新判读')+
   series('首次导入',s.initial)+series('最新结果',s)+
   '<p>已更新 '+amount(s.updated)+' 份。初评待复核 '+amount(s.initial.review)+' 项、确认漏问 '+amount(s.initial.miss)+
   ' 项。复核与模型判读均更新原记录，按首次上报日期统计。</p></section>',
   '<section class="wa-box wd-depth">'+head('分组充分率')+
   (s.segmented?series('一般资料',s.general)+series('其余要点',s.other)+
    '<p>可分组 '+amount(s.segmented)+' 份。已问不详 '+amount(s.unknown)+' 项，疑似漏问 '+amount(s.absent)+' 项。疑似漏问已计入待复核，不计作确认漏问。</p>':empty('历史记录没有分组数据'))+'</section>')
 }
 function interviews(data){
  const s=data.summary;
  const stage=r=>({manual:'教师复核',hybrid:'模型判读',local:'本地初评'})[r.stage]||'历史初评';
  return stats(metric('问诊评价',amount(s.interviews),s.testInterviews?'含模拟测试 '+amount(s.testInterviews)+' 份':'按评价次数统计','speech'),metric('问答轮次',amount(s.turns),'累计轮次','lineList'),
   metric('评价要点',amount(s.total),'资料充分 '+amount(s.ok)+' 项','clipboard'),metric('待复核',amount(s.review),'待澄清 '+amount(s.partial)+' 项','focus'))+
   pair(trend('评价趋势',data.daily,'interviews','问诊评价','turns','问答轮次'),breakdown(s))+
   compareAssessment(s)+
   table('问诊评价明细',['上报时间','问答轮次','要点总数',...statusKeys.map(k=>states[k]),'最新方式','数据来源','初评充分','初评待复核','初评漏问','一般资料充分','其余要点充分','已问不详','疑似漏问','最近更新'],
    data.interviews.map(r=>[stamp(r.at),amount(r.turns),amount(r.total),...statusKeys.map(k=>amount(r[k])),
     stage(r),r.test?'模拟测试':'日常使用',amount(r.initial?.ok??r.ok),amount(r.initial?.review??r.review),amount(r.initial?.miss??r.miss),
     r.stage?amount(r.generalOK)+' / '+amount(r.generalTotal):'—',r.stage?amount(r.ok-r.generalOK)+' / '+amount(r.total-r.generalTotal):'—',
     amount(r.unknown),amount(r.absent),stamp(r.updated)]),interviewNote+' 旧版初评仅保留原计数。',pager(data,s.interviews))
 }
 function usage(data){
  const s=data.summary;
  const status=k=>k==='pending'?'处理中':k==='done'?'成功':k==='failed'?'失败':'—';
  return stats(metric('模型调用',amount(s.aiCalls),'处理中 '+amount(s.aiPending)+(s.testCalls?' · 模拟含处理中 '+amount(s.testCalls):''),'graph'),
   metric('调用失败',amount(s.aiFailed),'含在调用次数中','alert'),metric('输入 Token',amount(s.aiInput),'输出 '+amount(s.aiOutput)+' Token','pages'),
   metric('预估费用',cost(s.aiCost),'人民币','chart'))+
   table('各模型用量',['模型','调用次数','失败','处理中','输入 Token','输出 Token','预估费用'],
    data.models.map(r=>[r.model,amount(r.calls),amount(r.failed),amount(r.pending),amount(r.input),amount(r.output),cost(r.cost)]),modelNote,shortcut('models','模型管理'))+
   table('调用记录',['调用时间','账号','模型','状态','输入 Token','输出 Token','预估费用','耗时（秒）','测试批次','用途 / 样本'],
    data.calls.map(r=>[stamp(r.at),r.uid==='qa'?'专项测试':r.uid==='guest'?'访客':r.uid||'—',r.model,status(r.state),amount(r.input),amount(r.output),cost(r.cost),
      Number.isFinite(r.elapsed)?(r.elapsed/1000).toFixed(3):'—',r.batch||'—',!r.batch&&r.sample==='chart'?'病历导入':!r.batch&&r.sample==='interview'?'问诊判读':r.sample||'—']),
     '每次请求单独记录。耗时从服务端发出请求计至完成判读，不含浏览器等待。',pager(data,s.aiCalls+s.aiPending))
 }
 const canReveal=()=>account.role==='super'&&account.verified;
 async function report(reveal=false){
  const slot=$wa('#waView'),fullIp=!!(reveal&&tab==='visits'&&canReveal()&&!document.hidden);
  slot.innerHTML='<div class="wa-lead wd-lead"><div><h1>'+reportTabs[tab]+'</h1><small class="wd-date">按北京时间统计</small></div>'+
   '<div class="wa-tools"><div class="wd-days" role="group" aria-label="统计时段">'+[1,7,30].map(d=>
    '<button type="button" data-wa="range" data-wval="'+d+'" aria-pressed="'+(d===days)+'">'+(d===1?'今天':'近 '+d+' 天')+'</button>').join('')+'</div>'+button('refresh','刷新')+'</div></div>'+
   '<div id="wdReport" aria-busy="true" data-full="'+fullIp+'"><div class="wa-box" role="status">正在读取统计数据…</div></div>';
  const host=$wa('#wdReport');
  try{
   const data=await call('metrics/report',{days,fullIp,...(metricScope!=='all'?{scope:metricScope}:{}),...(metricPage>1?{page:metricPage}:{})});
   if(host!==$wa('#wdReport'))return;
   if(data.days!==days||!data.summary||!!data.fullIp!==fullIp)throw Error('返回的统计数据不完整。');
   $wa('.wd-date').textContent='北京时间 · '+stamp(data.generatedAt)+' 更新';
   host.innerHTML=filters(data)+({overview,visits,interviews,usage})[tab](data)
  }catch(e){
   if(host!==$wa('#wdReport'))return;
   host.innerHTML='<div class="wa-box" role="alert"><h2>暂时无法读取统计数据</h2><p>'+esc(e.message)+'</p>'+button('refresh','重新读取')+'</div>'+tools()
  }finally{host.setAttribute('aria-busy','false')}
 }
 let root=null,account={},target=null,challenge='',tab='overview',restore=[],search='',dept='';
 const chosen=()=>target?target.p.title:'新建一份空白病历';
 const $wa=s=>root?.querySelector(s);
 function message(msg='',good=false){
  const e=$wa('#waNotice');if(!e)return;
  e.textContent=msg;e.hidden=!msg;e.classList.toggle('wa-ok',good);
  if(msg)e.scrollIntoView({block:'nearest'})
 }
 function free(){return !WenjiLists.dirty()||confirm('有尚未保存的清单，确定放弃编辑吗？')}
 function leave(force=false){
  if(!root)return true;
  if(!force&&!free())return false;
  WenjiLists.reset();root.remove();root=null;
  document.body.classList.remove('wa-open');visitStats.view();memberUI.refresh();
  for(const id of ['nav','app','lectureStrip'])$(id).inert=false;
  metricPage=1;metricScope='all';target=null;challenge='';restore=[];drafts=[];timeline=[];relatedState=null;return true
 }
 async function call(path,value={},binary=false){
  const resp=await fetch('/_wenji/admin/'+path,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',referrerPolicy:'no-referrer',headers:{'Content-Type':binary?'application/octet-stream':'application/json','X-Wenji':'admin-v1'},body:binary?value:JSON.stringify(value)});
  if(path==='excel-out'&&resp.ok&&resp.headers.get('content-type')?.includes('spreadsheetml'))return resp.blob();
  const data=await resp.json().catch(()=>null);
  if(!resp.ok||!data){
   if(resp.status===401&&account.active)expire()
   if(path==='metrics/report'&&resp.status===404&&data?.error==='未找到操作。')throw Error('主站统计服务正在升级，病例与清单仍可从下方入口维护。')
   throw Error(data?.error||(resp.status===429?'尝试过于频繁，请稍后再试。':'暂时无法连接管理服务，请稍后重试。'))
  }
  return data
 }
 const api={
  get canArchive(){return account.role==='super'},
  related:list=>showRelated(list),
  read:()=>call('read'),save:l=>call('save',validateChecklist(l)),remove:l=>call('remove',{id:l.id,version:l.version}),
  excelIn:async f=>validateChecklist(await call('excel-in',f,true)),
  excelOut:async l=>download(l.id+'--'+l.version+'.xlsx',await call('excel-out',validateChecklist(l)),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
  async apply(list){
   const result=withChecklist(target||makeWork(seedProfile(S.create('custom'))),list);
   if(!target){result.p.title=list.name+' · 护理评估';result.p.department=list.dept==='通用'?'':list.dept}
   if(target&&copies.has(target.p))copies.add(result.p);
   if(target&&cloud.has(target.p))cloud.set(result.p,cloud.get(target.p));
   start(result);inform('清单已应用到新病历，请核对口述资料和病例事实。')
  },
  get targetLabel(){return chosen()}
 };
 function start(w){
  const id='managed-'+newKey();leave(true);spaces.set(id,w);caseChange(id)
 }
 function shell(html,logged=false){
  if(!root)return;
  const body='<div class="wa-body"><div id="waNotice" role="alert" hidden></div><div id="waView">'+html+'</div></div>';
  root.innerHTML=logged?'<div class="wd-shell">'+navigation()+'<div class="wd-stage">'+adminHeader()+body+'</div></div>':
    '<header class="wa-head"><div class="wa-bar"><img src="'+brandCompact+'" alt="问迹"><b>教学管理</b><div class="wa-space"></div>'+button('back','返回工作台','wa-plain')+'</div></header>'+body;
  if(logged)$wa('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest'});
  root.scrollTop=0
 }
 function drawLogin(){
  if(!root)return;
  shell('<section class="wa-login"><div class="wa-logo">'+markSvg+'</div><h1>问迹教学管理</h1><p>数据看板、病例模板与问诊清单</p>'+
   (challenge?'<div class="wa-ticket">账号 '+esc(loginUid)+' · 本次验证编号 10 分钟内有效<code>'+esc(challenge)+'</code>'+button('copy','复制编号')+' '+link(actions,'打开 GitHub')+'</div><p>请用仓库所有者账号运行工作流，在「管理验证编号」中填写此编号，其余选项保持默认。</p>'+button('status','已验证，继续','wa-primary')+button('cancelAuth','返回密码登录','wa-plain'):
    '<label>管理账号<input id="waUid" name="username" type="text" autocomplete="username" inputmode="numeric" maxlength="5" placeholder="请输入账号" value="'+esc(loginUid)+'"></label><label>管理密码<input id="waPassword" name="password" type="password" autocomplete="current-password" maxlength="128" placeholder="请输入密码"></label>'+button('login','登录','wa-primary')+button('challenge','通过 GitHub 验证管理员','wa-plain'))+
   '<small>仅限教学内容维护人员。<br>成功登录时记录方式、时间及来源 IP，用于管理审计。</small></section>')
 }
 function drawAccount(){
  $wa('#waView').innerHTML='<div class="wa-lead"><h1>登录与安全</h1><p>'+esc(identityText())+' · 登录有效期 8 小时</p></div><section class="wa-box wa-security"><h2>管理密码</h2>'+
   (account.verified?'<p>已通过 GitHub 验证。设置密码后可以直接登录，其他管理会话将退出。</p><label>新密码<input type="password" autocomplete="new-password" id="waNew" placeholder="至少 12 个字符" maxlength="128"></label><label>再输入一次<input type="password" autocomplete="new-password" id="waAgain" maxlength="128"></label>'+button('set','保存管理密码','wa-primary'):'<p>要设置或重置密码，请退出登录并通过 GitHub 验证。</p>'+button('out','退出登录'))+'</section>'
 }
 function casesView(){
  const depts=CaseGroups.directory(published.cases).ordered;
  $wa('#waView').innerHTML='<div class="wa-lead"><div><h1>共享病例库</h1><p>'+published.cases.length+' 个病例　·　'+depts.length+' 个专科</p></div><div class="wa-tools">'+button('shortcut','病例分组','','groups')+button('import','导入标准病例')+button('chartPaste','文本导入')+button('new','＋ 新建病历','wa-primary')+'</div></div>'+
   '<div class="wa-focus"><div>'+icon('clipboard')+'<strong>'+esc(target?target.p.title:'选择下方病例，或新建病历')+'</strong></div><div class="wa-tools">'+(target?button('edit','编辑副本')+button('export','导出标准病例'):'')+button('tab','选用问诊清单','wa-primary','lists')+'</div></div>'+
   '<p class="wd-helper">编辑模板将打开病历编制台。请在「方案与文件」中保存云端草稿，核对后导出署名文件并提交至 GitHub。</p><div class="wa-filter"><input id="waFind" type="search" aria-label="检索病例" placeholder="检索病例名称、专科或编号" value="'+esc(search)+'"><select id="waDept" aria-label="按专科筛选"><option value="">全部专科</option>'+depts.map(d=>'<option value="'+esc(d)+'" '+(d===dept?'selected':'')+'>'+esc(N.surgery.branches.includes(d)?'基本外科 / '+d:specialtyLabel(d))+'</option>').join('')+'</select></div><div id="waCases"></div>';
  renderCases()
 }
 function renderCases(){
  const key=search.toLowerCase().trim();
  const a=published.cases.filter(d=>(!dept||(dept===N.surgery.general?N.surgery.inGeneral(d):dept===CaseGroups.where(d).section))&&[d.id,d.dx,d.dept,N.surgery.sectionName(d),CaseGroups.label(CaseGroups.where(d)),...d.chiefs,...(d.aliases||[])].join(' ').toLowerCase().includes(key));
  $wa('#waCases').innerHTML=a.map(d=>'<article><div><strong>'+esc(d.dx)+'</strong><small>'+esc(N.surgery.sectionName(d))+(d.catalogGroup?'　·　分组 '+esc(CaseGroups.label(d.catalogGroup)):'')+'　·　'+esc(d.id)+'　·　v'+esc(d.version)+'　·　发布者 '+esc(publisherName(d))+'</small></div><div class="wa-tools">'+button('use','套用清单','wa-plain',d.id)+button('revise','编辑模板','',d.id)+button('copyCase','复制','',d.id)+(account.role==='super'&&d.id!=='copd'?button('shelve','下架文件','wa-plain',d.id):'')+'</div></article>').join('')||'<div class="wa-box">没有符合条件的病例。</div>'
 }
 async function history(){
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>版本与发布</h1><p>问迹 v'+APP_VERSION+'　·　病例目录 '+esc(published.revision)+'</p></div></div>'+
   '<section class="wa-box"><h2>发布共享病例</h2><p>当前署名为 '+esc(account.name)+'。请在云端草稿核对问答、评分和打印结果，下载署名版后，保留原文件名并手动提交到 GitHub 的 cases 目录。通过检查后两站自动更新。</p><p>共享库会公开病例及其判读条件。请勿上传个人方案、真实病历、学员记录或保密试题。</p><div class="wa-tools">'+link(git+'/upload/main/cases','提交标准病例')+link(actions,'查看发布与回退')+link(git+'/tags','源码备份')+'</div></section>'+
   '<section class="wa-box"><h2>病例修订记录</h2><p>还原会生成待审核草稿。已导出只表示生成了署名文件，提交后与共享目录一致才显示已上线。</p><div id="waAudit">正在读取…</div></section>'+
   '<section class="wa-box"><h2>问诊清单版本</h2><p>还原会另存为新版本，已有病历仍使用原清单。独立清单仅供管理员使用，套用到共享病例后会随该病例公开。</p><div id="waLog">正在读取…</div></section>';
  const [rows,audit]=await Promise.all([call('history'),cms('history')]);
  if(slot!==$wa('#waView'))return;
  timeline=audit;activity();restore=rows;
  $wa('#waLog').innerHTML=rows.map((r,i)=>'<article><div><strong>'+esc(r.name)+'</strong><small>'+esc(r.id)+' · v'+esc(r.version)+'　'+stamp(r.at)+'　'+(r.archived?'已归档':'使用中')+'</small></div><div class="wa-tools">'+button('oldX','导出 Excel','',i)+(r.archived&&account.role==='super'?button('restore','还原','',i):'')+'</div></article>').join('')||'还没有保存记录。'
 }
 async function panel(which){
  if(!free())return;
  WenjiLists.reset();tab=which;metricPage=1;shell('',true);
  if(Object.hasOwn(reportTabs,tab))return report();
  if(tab==='drafts')return showDrafts();
  if(tab==='groups')return CaseGroups.mount($wa('#waView'),{cms,button,message,async done(saved){
   await panel('drafts');
   if(tab!=='drafts'||!$wa('#waDrafts'))return;
   const savedSeq=new Set(saved.map(r=>r.seq));
   const boxes=[...root.querySelectorAll('[data-draft]')].filter(el=>savedSeq.has(drafts[+el.dataset.draft].seq));
   if(boxes.length!==saved.length){message('分组已保存，部分草稿有新版本。请重新核对。');return}
   for(const el of boxes)el.checked=true;
   message('已调整 '+saved.length+' 份草稿的分组，并勾选本批病例。请核对草稿的全部修订，再下载署名文件并统一提交。',true)
  }});
  if(tab==='lists')return WenjiLists.mount($wa('#waView'),api);
  if(tab==='models')return mountAiAdmin($wa('#waView'),account,expire);
  if(tab==='account')return drawAccount();
  if(tab==='history')return history();
  casesView()
 }
 async function status(){
  const res=await call('status');if(!root)return;
  setAccount(res);
  if(!res.active){WenjiLists.reset();drawLogin();if(challenge)message('还没有完成验证。请检查 GitHub 操作是否成功。');return}
  challenge='';
  await panel(res.verified&&!res.password?'account':tab);
 }
 async function action(id,val){
  if(id==='back'){if(leave())routes.sync(true);return}
  if(id==='status')return status();
  if(id==='cancelAuth'){challenge='';drawLogin();return}
  if(id==='challenge'||id==='login'){
   loginUid=$wa('#waUid').value.trim();
   if(!/^\d{5}$/.test(loginUid))throw Error('请输入五位管理账号。')
  }
  if(id==='challenge'){const res=await call('challenge',{uid:loginUid});challenge=res.challenge;drawLogin();return}
  if(id==='copy'){await navigator.clipboard.writeText(challenge);message('已复制验证编号。',true);return}
  if(id==='login'){await call('login',{uid:loginUid,password:$wa('#waPassword').value});return status()}
  if(id==='out'){
   if(!free())return;
   await call('logout');loginUid='';expire(false);return
  }
  if(!account.active)return;
  if(['openDraft','issueDraft','issueBatch','roll','applyMany','allRelated','allDrafts','onlyLinks','goDrafts'].includes(id))return cmsAction(id,val);
  if(id==='set'){
   const password=$wa('#waNew').value;
   if(password!==$wa('#waAgain').value)throw Error('两次输入的密码不一致。');
   await call('password',{password});account.verified=false;account.password=true;drawAccount();message('已更新管理密码。',true);return
  }
  if((id==='tab'||id==='shortcut')&&Object.hasOwn(menu,val))return panel(val);
  if(Object.hasOwn(reportTabs,tab)){
   if(id==='range'&&[1,7,30].includes(+val)){metricPage=1;days=+val;return report()}
   if(id==='source'&&['all','test','regular'].includes(val)){metricPage=1;metricScope=val;return report()}
   if(id==='detailPage'&&Number.isInteger(+val)&&+val>=1&&+val<=1000000){
    metricPage=+val;await report();$wa('.wd-pagination')?.scrollIntoView({block:'center'});return
   }
   if(id==='refresh'||id==='mask')return report();
   if(id==='reveal'&&tab==='visits'&&canReveal())return report(true)
  }
  if(id==='new'){start(makeWork(seedProfile(S.create('custom'))));scope='all';draw();configure();return}
  if(id==='chartPaste'){leave(true);routes.sync(true);chartImport.open();return}
  if(id==='import'){leave(true);routes.sync(true);$('caseFile').click();return}
  if(id==='restore'&&account.role!=='super')throw Error('仅超级管理员可以还原清单。');
  if(id==='restore'||id==='oldX'){
   const r=restore[+val],l=await call('get',{id:r.id,version:r.version});
   if(id==='oldX')return api.excelOut(l);
   const v=restore.filter(x=>x.id===l.id).map(x=>x.version).sort(compareVersions).at(-1).split('.').map(Number);v[2]++;l.version=v.join('.');
   if(confirm('将「'+l.name+'」还原为 v'+l.version+'？')){await api.save(l);await history();message('已还原清单。',true)}return
  }
  if(id==='export'||id==='edit'){
   const w=makeWork(copyObj(target.p));w.custom=copyObj(target.custom);w.p.id=newKey();start(w);
   if(id==='export')caseExportDialog(true);return
  }
  const d=published.cases.find(v=>v.id===val);
  if(!d)return;
  if(id==='shelve'){
   if(d.id==='copd')throw Error('慢阻肺教学示例由系统保留。');
   if(!confirm('生成「'+d.dx+'」的下架文件？提交到 GitHub 并通过发布检查后生效。'))return;
   const {publisher,receipt,...clean}=d;
   const item=await issueCase({...clean,version:nextCaseVersion(d),retired:true,change:'从共享目录下架'},null);
   download(caseFileName(item),JSON.stringify(validateCase(item),null,2),'application/json');return panel('history')
  }
  const fresh=startPlan(d);
  if(id==='use'){target=fresh;return panel('lists')}
  if(id==='copyCase'){copies.add(fresh.p);fresh.p.title=('副本 · '+fresh.p.title).slice(0,100)}
  start(fresh)
 }
 async function open(fromEditor=false,destination){
  if(root)return;
  if(fromEditor)window.history.pushState({},'',siteRoot+'admin');
  target=fromEditor&&(authorPlan()||['data','results'].includes(page))&&!wk().demo?wk():null;
  tab=destination||(target?'lists':'overview');search=dept='';
  document.title='教学管理 · 问迹 WENJI';
  const host=root=document.createElement('div');root.id='wjAdmin';root.setAttribute('role','main');
  document.body.append(root);document.body.classList.add('wa-open');visitStats.view();
  for(const id of ['nav','app','lectureStrip'])$(id).inert=true;
  root.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'&&e.target.id==='waPassword')$wa('[data-wa=login]')?.click()});
  root.addEventListener('input',e=>{if(e.target.id==='waFind'){search=e.target.value;renderCases()}});
  root.addEventListener('change',e=>{if(e.target.id==='waDept'){dept=e.target.value;renderCases()}});
  root.addEventListener('click',async e=>{
   const b=e.target.closest('[data-wa]');if(!b||b.disabled)return;
   b.disabled=true;message();
   try{await action(b.dataset.wa,b.dataset.wval)}
   catch(err){message(err.message)}
   finally{b.disabled=false}
  });
  shell('<div class="wa-login">正在核对管理权限…</div>');
  if(!onMain()){shell('<section class="wa-login"><h1>教学管理</h1><p>请在问迹主站使用管理服务。</p>'+link('https://wenjilab.com/admin','进入问迹管理后台')+'</section>');return}
  try{await status()}catch(e){if(root===host){shell('<section class="wa-login"><h1>教学管理</h1><p>暂时无法连接管理服务。工作台仍可正常使用。</p>'+button('status','重试')+'</section>');message(e.message)}}
 }
 if(online&&window.addEventListener){
  window.addEventListener('pageshow',e=>{if(e.persisted&&root)location.reload()});
  document.addEventListener('visibilitychange',async()=>{
   if(document.hidden&&$wa('#wdReport[data-full="true"]'))report();
   if(account.active&&document.visibilityState==='visible'){
    try{const res=await call('status');if(!res.active||res.uid!==account.uid||res.role!==account.role||res.verified!==account.verified)expire()}
    catch(e){message(e.message)}
   }
  })
 }
 const copies=new WeakSet();
 const onMain=()=>online&&location.hostname==='wenjilab.com';
 const identityText=()=>account.name+' · '+account.uid+' · '+(account.role==='super'?'超级管理员':'病例维护');
 const who=uid=>publisherLabels[uid]||'未署名';
 const timeText=x=>stamp(x.at);
 const sourceCase=id=>published.cases.find(x=>x.id===id);
 const currentDraft=()=>cloud.get(wk().p)?.item;
 let cloud=new WeakMap(),drafts=[],timeline=[],relatedState=null,loginUid='';
 function setAccount(res){
  if(res.uid!==account.uid)cloud=new WeakMap();
  account=res;
  if(root)memberUI.adminChanged(res);
  try{if(res.active)sessionStorage.setItem('wenji-maintenance','1');else sessionStorage.removeItem('wenji-maintenance')}catch{}
 }
 function expire(notify=true){
  setAccount({});target=null;challenge='';drafts=[];timeline=[];restore=[];relatedState=null;tab='overview';WenjiLists.reset();
  if(root){drawLogin();if(notify)message('管理会话已结束，请重新登录。')}
 }
 function editorTools(){
  if(!onMain()||!account.active)return '';
  return (authorPlan()&&!wk().demo?btn('manageSave','保存云端草稿','file'):'')+
    btn('manageDrafts','云端草稿','folder')+btn('adminPanel','选用问诊清单','clipboard')+btn('manageDashboard','管理看板','grid')
 }
 async function cms(op,options={}){
  const actor=account.uid;
  if(!onMain()||!account.active||!actor)throw Error('请在主站登录教学管理。');
  const out=await call('cms/'+op,{...options,actor});
  if(account.uid!==actor)throw Error('管理会话已变化，请重新打开。');
  return out
 }
 function requestRow(item,record){
  const {receipt,publisher,...body}=item;
  return {item:body,base:record?.base??(sourceCase(body.id)?.version||''),seq:record?.seq||0}
 }
 function editing(item){
  const row=cloud.get(wk().p);
  return row?.item.id===item.id?row:null
 }
 async function saveDraft(item){
  const plan=wk().p;
  const [row]=await cms('save',{batch:[requestRow(item,editing(item))]});
  cloud.set(plan,row);
  return row
 }
 async function issueCase(item,record=editing(item)){
  const [signed]=await cms('issue',{reviewed:true,batch:[requestRow(item,record)]});
  return signed
 }
 function listSummary(lists){
  return (lists||[]).map(l=>esc(l.name)+' v'+esc(l.version)).join('、')||'病例内置考点'
 }
 async function showDrafts(){
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>云端草稿</h1><p>两位维护者共享。保存草稿不会改变公开病例。当前署名　'+esc(account.name)+'</p></div><div class="wa-tools">'+button('allDrafts','全选 / 取消')+button('issueBatch','下载所选署名包','wa-primary')+'</div></div><div id="waDrafts" class="wa-records">正在读取…</div>';
  const result=await cms('drafts');if(slot!==$wa('#waView'))return;
  drafts=result;
  $wa('#waDrafts').innerHTML=drafts.map((r,i)=>{
   const d=r.item,old=sourceCase(d.id);
   return '<article><label class="wa-choice"><input type="checkbox" data-draft="'+i+'"><span><strong>'+esc(d.dx)+(d.retired?' · 待下架':'')+'</strong>　v'+esc(d.version)+'<small>'+esc(CaseGroups.label(CaseGroups.where(d)))+' · '+esc(d.id)+' · '+(old?'线上发布者 '+esc(publisherName(old)):'新增病例')+'</small><small>'+esc(who(r.uid))+' 修订于 '+timeText(r)+(r.exported?' · 已导出，待核对上线':'')+'</small><small>'+listSummary(d.config?.lists)+'</small></span></label><div class="wa-tools">'+(d.retired?'':button('openDraft','继续编辑','',i))+button('issueDraft','下载署名版','wa-primary',i)+'</div></article>'
  }).join('')||'<p>暂无待发布的病例。可在病例管理中修订或新建，完成后通过“方案与文件”保存云端草稿。</p>'
 }
 function activity(){
  $wa('#waAudit').innerHTML=timeline.map((r,i)=>{
   const d=sourceCase(r.id),publishedNow=d&&r.receipt&&d.receipt===r.receipt;
   const state=r.action==='base'?'线上版本存档':r.action==='draft'?'草稿修订':publishedNow?'已上线':'已导出署名版';
   return '<article><div><strong>'+esc(r.dx)+' · v'+esc(r.version)+'</strong><small>'+state+'　·　'+esc(who(r.uid))+'　·　'+timeText(r)+'</small><small>'+esc(CaseGroups.label(CaseGroups.where(r)))+'　·　'+listSummary(r.lists)+'</small></div>'+
    (account.role==='super'&&!r.retired?button('roll','还原为草稿','',i):'')+'</article>'
  }).join('')||'<p>暂无病例修订记录。</p>'
 }
 async function downloadRows(rows){
  if(!rows.length)throw Error('请先选择病例。');
  if(!confirm('即将以「'+account.name+'」署名导出 '+rows.length+' 份病例。请确认仅含已核对的模拟教学资料。导出后还需手动提交到 GitHub。'))return;
  const signed=await cms('issue',{reviewed:true,batch:rows.map(r=>requestRow(r.item,r))});
  if(!Array.isArray(signed)||signed.length!==rows.length)throw Error('导出版本数与所选病例不匹配。');
  signed.forEach((x,i)=>{
   const {publisher,receipt,...payload}=validateCase(x);
   if(!receipt||publisher!==account.uid||stableText(payload)!==stableText(rows[i].item))throw Error('导出内容或发布者与所选病例不一致。')
  });
  const file=signed.length===1?caseFileName(signed[0]):'teaching-'+signed[0].receipt.slice(0,16)+'.bundle.json';
  const body=JSON.stringify(signed.length===1?signed[0]:signed);
  if(new Blob([body]).size>2000000)throw Error('病例包超过 2 MB，请分批导出。');
  download(file,body,'application/json');await showDrafts();message('已生成署名文件。请到“版本与发布”手动提交，审核通过后两站自动更新。',true)
 }
 async function showRelated(list){
  if(!free())return;
  WenjiLists.reset();shell('',true);
  const slot=$wa('#waView');
  slot.innerHTML='<div class="wa-lead"><div><h1>'+esc(list.name)+'　v'+esc(list.version)+'</h1><p>勾选要关联或更新的病例。每个病例会生成新草稿，原有成绩和在用版本保持不变。</p></div>'+button('tab','返回问诊清单库','','lists')+'</div><div id="waRelation">正在比对云端草稿和共享病例…</div>';
  const saved=await cms('drafts');if(slot!==$wa('#waView'))return;
  const pool=new Map(published.cases.map(item=>[item.id,{item}]));
  for(const r of saved)pool.set(r.item.id,r);
  const choices=[...pool.values()].filter(r=>!r.item.retired).map(r=>({...r,prev:r.item.config?.lists?.find(l=>l.id===list.id)}))
   .sort((a,b)=>Number(!!b.prev)-Number(!!a.prev)||Number(b.item.dept===list.dept)-Number(a.item.dept===list.dept));
  relatedState={list,choices};
  const matches=choices.filter(r=>r.prev);
  $wa('#waRelation').innerHTML='<div class="wa-filter"><input type="search" id="waMatch" placeholder="筛选专科、病例名称或编号" aria-label="筛选关联病例">'+button('onlyLinks','已关联 '+matches.length+' 例')+button('allRelated','选择当前结果')+button('applyMany','批量生成草稿','wa-primary')+'</div><section class="wa-records">'+choices.map(({item:d,seq,prev},i)=>{
    const same=prev&&compareVersions(prev.version,list.version)>=0;
    return '<article data-rel="'+i+'"><label class="wa-choice"><input type="checkbox" data-pick="'+i+'" '+(same?'disabled':'')+'><span><strong>'+esc(d.dx)+'</strong>　'+esc(d.dept)+'<small>'+esc(d.id)+'　·　'+(seq?'云端草稿':'线上病例 · 发布者 '+esc(publisherName(d)))+'　·　'+(prev?'已关联 v'+esc(prev.version)+(same?'（无需更新）':' → v'+esc(list.version)):'尚未关联')+'</small></span></label></article>'
   }).join('')+'</section>';
  $wa('#waMatch').oninput=filterRelations
 }
 function filterRelations(){
  const box=$wa('#waMatch'),q=box.value.trim().toLowerCase();
  for(const el of root.querySelectorAll('[data-rel]')){
   const r=relatedState.choices[+el.dataset.rel],d=r.item;
   el.hidden=(!!relatedState.linked&&!r.prev)||![d.id,d.dept,d.dx].join(' ').toLowerCase().includes(q)
  }
 }
 function checkedRows(attr,list){
  return [...root.querySelectorAll('[data-'+attr+']:checked')].map(el=>list[+el.dataset[attr]])
 }
 function selectAll(selector){
  const rows=[...root.querySelectorAll(selector)],all=rows.every(e=>e.checked);
  for(const el of rows)el.checked=!all
 }
 function addPatch(v){const a=v.split('.').map(Number);a[2]++;return a.join('.')}
 async function cmsAction(id,val){
  if(id==='allDrafts')return selectAll('[data-draft]');
  if(id==='openDraft'){
   const row=drafts[+val],w=startPlan(row.item);cloud.set(w.p,row);start(w);return
  }
  if(id==='issueDraft')return downloadRows([drafts[+val]]);
  if(id==='issueBatch')return downloadRows(checkedRows('draft',drafts));
  if(id==='onlyLinks'){relatedState.linked=!relatedState.linked;filterRelations();$wa('[data-wa=onlyLinks]').textContent=relatedState.linked?'显示所有病例':'仅看已关联';return}
  if(id==='allRelated')return selectAll('[data-rel]:not([hidden]) [data-pick]:enabled');
  if(id==='applyMany'){
   const {choices,list}=relatedState,rows=checkedRows('pick',choices);
   if(!rows.length)throw Error('请先选择需要更新的病例。');
   if(!confirm('将「'+list.name+'」v'+list.version+' 套用到 '+rows.length+' 份病例，保存为云端草稿。清单不含患者回答，请逐例核对新增考点。'))return;
   const batch=rows.map(r=>{
    const d=r.item;
    try{
     const w=withChecklist(startPlan(d),list);
     w.p.title=d.config?.title||d.dx+' · 护理评估';
     const item=makeTeachingCase(w.p,w.custom,{mode:'draft',id:d.id,version:r.seq?d.version:addPatch(d.version),dx:d.dx,dept:d.dept,chief:d.chiefs[0],change:'关联 '+list.name+' v'+list.version});
     return requestRow(item,r.seq?r:null)
    }catch(e){throw Error(d.dx+' · '+e.message)}
   });
   await cms('save',{batch});await panel('drafts');message('已保存 '+batch.length+' 份关联草稿，请逐份核对后导出。',true);return
  }
  if(id==='roll'&&account.role==='super'){
   const src=timeline[+val],d=sourceCase(src.id);
   const [old,saved]=await Promise.all([cms('version',{seq:src.seq}),cms('drafts')]);
   const prior=saved.find(x=>x.item.id===src.id);
   const v=[d?.version,prior?.item.version,...timeline.filter(x=>x.id===src.id).map(x=>x.version)].filter(Boolean).sort(compareVersions).at(-1);
   if(!confirm('将「'+src.dx+'」v'+src.version+' 恢复为新草稿 v'+addPatch(v)+'？当前草稿会保留在修订记录中。'))return;
   const item={...old.item,version:addPatch(v),change:'还原自 v'+src.version};
   delete item.retired;
   await cms('rollback',{from:src.seq,batch:[requestRow(item,prior)]});await panel('drafts');message('已还原为新草稿。共享目录尚未更改。',true);return
  }
 }
 try{
  if(onMain()&&sessionStorage.getItem('wenji-maintenance')==='1'&&!location.pathname.includes('/admin')){
   call('status').then(res=>{
    if(root)return;
    const restored=res.active&&!account.active;
    setAccount(res);
    // The session check can finish after a locally restored result has drawn.
    if(restored&&page==='results'&&!$('pop').open&&$('app').querySelector('.review-steps'))draw()
   }).catch(()=>{})
  }
 }catch{}
 function acceptUser(res){
  if(root)return;
  if(res.active&&['editor','super'].includes(res.role)){
   if(account.uid&&account.uid!==res.uid)expire(false);
   const restored=!account.active;
   setAccount(res);
   if(restored&&page==='results'&&!$('pop').open&&$('app').querySelector('.review-steps'))draw()
  }else if(account.active)expire(false)
 }
 return {open,leave,acceptUser,isOpen:()=>!!root,identity:()=>({...account}),isCopy:()=>copies.has(wk().p),editorTools,currentDraft,saveDraft,issueCase}

})();
