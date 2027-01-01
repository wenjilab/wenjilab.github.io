// Single admin view. A comparison can only use the bundled teaching script.
// Every run requires fresh consent. Nothing is written to browser storage.
async function mountAiAdmin(root,account,expire){
 const AI=WenjiAI, models=AI.models;
 const superUser=account.role==='super', verified=superUser&&account.verified;
 const scenarios={full:'完整问诊',omit:'删去 5 轮追问',vague:'5 项回答改为“不知道”'};
 const resultNames={ok:'资料充分',partial:'待澄清',unknown:'回答不明确',absent:'未获资料',conflict:'需复核',na:'不适用'};
 const askNames={direct:'主动询问',follow:'追问核实',volunteer:'患者主动提供',none:'未主动询问'};
 const subjects={self:'本人',other:'他人',unknown:'不明'};
 const money=value=>Number.isFinite(value)?'¥'+value.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:6}):'—';
 const amount=value=>Number.isFinite(value)?value.toLocaleString('zh-CN'):'—';
 const selected=(v,s)=>s===v?' selected':'';
 const checked=x=>x?' checked':'';
 const lock=x=>x?' disabled':'';
 const btn=(id,text,primary=false,disabled=false)=>'<button type="button" class="wa-btn'+(primary?' wa-primary':'')+'" data-aim="'+id+'"'+lock(disabled)+'>'+text+'</button>';
 const $m=id=>root.querySelector('#wam-'+id);
 const modelOptions=s=>models.map(m=>'<option value="'+esc(m.id)+'"'+selected(m.id,s)+'>'+esc(m.label)+'</option>').join('');
 const trials=new Map();
 let stat=null,mode='full',busy=false,comparing=false,stop=false,onlyDifferences=false;
 const trial=()=>{
  if(!trials.has(mode)){
   const src=AI.copd(mode);
   trials.set(mode,{src,runs:new Map(),baseline:new Map(src.rows.map(row=>[row.id,row])),turns:new Map(src.turns.map(t=>[t.id,t]))})
  }
  return trials.get(mode)
 };
 function notice(text='',error=false){
  const line=$m('notice');
  if(!line||!root.isConnected)return;
  line.textContent=text;line.hidden=!text;line.classList.toggle('wam-error',error)
 }
 function errorMessage(error){
  if(error?.status===401&&root.isConnected){expire();return '会话已失效'}
  return error?.message||'管理服务暂不可用，请稍后重试。'
 }
 function header(){
  root.innerHTML='<div class="wa-lead"><div><h1>模型管理</h1><p>阿里云百炼 · 北京　/　教学判读与测试</p></div>'+btn('refresh','刷新用量')+'</div>'+
   '<div class="wam" id="wam-panel"><div role="status" aria-live="polite" id="wam-notice" hidden></div>'+
   '<div class="wam-grid"><section class="wa-box" id="wam-config">正在读取服务配置…</section>'+
   '<section class="wa-box" id="wam-meter"><h2>调用与预算</h2><p>等待后台返回用量。</p></section></div>'+
   '<section class="wa-box" id="wam-test"></section></div>'
 }
 function config(){
  const s=stat;
  if(!s){$m('config').innerHTML='<h2>模型判读</h2><p>未读取到服务配置。仍可查看本地规则结果。</p>';return}
  const title=!s.configured?'未配置密钥':!s.enabled?'已停用':'已启用';
  const checkbox=(id,text,active,disabled)=>'<label class="wam-check"><input type="checkbox" id="wam-'+id+'"'+checked(active)+lock(disabled)+'>'+text+'</label>';
  const input=(id,text,num)=>'<label>'+text+'<input type="number" id="wam-'+id+'" required step="0.01" min="0.01" max="50" value="'+esc(num)+'"'+lock(!superUser)+'></label>';
  $m('config').innerHTML='<div class="wam-head"><h2>模型判读</h2><span class="wam-status'+(s.configured&&s.enabled?' wam-on':'')+'">'+title+'</span></div>'+
   '<form id="wam-form"><fieldset id="wam-settings"><div class="wam-fields">'+
   '<label>初次判读<select id="wam-primary"'+lock(!verified)+'>'+modelOptions(s.primary)+'</select></label>'+
   '<label>疑难复核<select id="wam-secondary"'+lock(!verified)+'>'+modelOptions(s.secondary)+'</select></label>'+
   input('daily','常规日限额（元）',s.daily)+input('limit','累计限额（元）',s.limit)+'</div>'+
   '<div class="wam-checks">'+checkbox('enabled','启用模型调用',s.enabled,!superUser||(!s.enabled&&(!verified||!s.configured)))+
   checkbox('review','启用二次复核',s.review,!superUser||(!s.review&&!verified))+'</div>'+
   (!s.configured?'<p>需在服务器配置百炼密钥。此处不接收或显示密钥。</p>':'')+
   '<p>'+(verified?'设置仅影响后续请求。每日限额不得超过累计限额，累计上限 50 元。':superUser?
    '当前可暂停调用、关闭复核或调低限额。启用、换模型或提高限额需退出后通过 GitHub 验证超级管理员。':'仅超级管理员可修改设置。')+'</p>'+
   (superUser?'<div class="wa-tools"><button type="submit" class="wa-btn wa-primary" id="wam-save">保存设置</button><span id="wam-saved" role="status"></span></div>':'')+'</fieldset></form>'
 }
 function meter(){
  const s=stat;
  if(!s){$m('meter').innerHTML='<h2>调用与预算</h2><p>暂无用量数据，请稍后刷新。</p>';return}
  const totals=[['今日已计',s.today],['累计已计',s.spent,s.limit],['待结算预留',s.reserved]];
  $m('meter').innerHTML='<div class="wam-head"><h2>调用与预算</h2><small>人民币 · 北京时间</small></div>'+
   '<dl class="wam-budget">'+totals.map(([label,value,cap])=>'<div><dt>'+label+'</dt><dd>'+money(value)+(cap?'<small> / '+money(cap)+'</small>':'')+'</dd></div>').join('')+'</dl>'+
   '<div class="wam-scroll" tabindex="0" aria-label="各模型调用统计"><table><thead><tr><th>模型</th><th>调用</th><th>失败</th><th>输入</th><th>输出</th><th>费用</th></tr></thead><tbody>'+
   models.map(m=>{const row=s.usage.find(r=>r.model===m.id)||{calls:0,failed:0,input:0,output:0,cost:0};
    return '<tr><th scope="row">'+esc(m.label)+'</th>'+[row.calls,row.failed,row.input,row.output].map(n=>'<td>'+amount(n)+'</td>').join('')+'<td>'+money(row.cost)+'</td></tr>'
   }).join('')+'</tbody></table></div><p>输入、输出按 Token 统计。费用为用量估算，实际扣款以百炼账单为准。常规日限额仅限制管理功能的密码登录调用。日常问诊使用 DeepSeek，访客每个公网 IP 累计 1 元，登录后无个人额度上限，均受站点累计预算限制。GitHub 验证后的管理测试及服务器授权的专项批次可使用全部剩余累计额度。每份均提交完整问答与所选口述清单。</p>'+
   '<small>判读版本 '+esc(s.version)+'　·　规则 '+esc(RULES_VERSION)+'</small>'
 }
 const settings=()=>({primary:$m('primary').value,secondary:$m('secondary').value,daily:$m('daily').valueAsNumber,limit:$m('limit').valueAsNumber,
  enabled:$m('enabled').checked,review:$m('review').checked});
 const changed=()=>superUser&&stat&&Object.entries(settings()).some(([key,v])=>v!==stat[key]);
 const runAllowed=()=>stat?.configured&&stat.enabled&&!changed()&&(stat.fullBudget||(stat.regularToday??(stat.today+stat.reserved))<stat.daily)&&stat.spent+stat.reserved<stat.limit;
 function canRun(){
  if(!$m('run'))return;
  $m('run').disabled=busy||!runAllowed()||!$m('consent').checked;
  $m('consent').disabled=busy||!runAllowed();
  $m('scenario').disabled=busy;
  root.querySelector('[data-aim="refresh"]').disabled=busy;
  if($m('settings'))$m('settings').disabled=busy;
  $m('stop').hidden=!comparing;
  $m('blocked').textContent=!stat?'未读取到服务配置。':changed()?'请先保存设置或刷新用量。':!stat.configured?'密钥未配置，仅显示规则结果。':!stat.enabled?'模型调用已关闭。':!runAllowed()?'可用额度不足或仍有待结算请求。':''
 }
 function testView(){
  const {src}=trial();
  $m('test').innerHTML='<div class="wam-head"><div><h2>慢阻肺 · 三模型对比</h2><p>同一套模拟问答和清单，由各模型独立判读。重点查看痰量变化、排痰难易、吸入药频次、吸氧时长和装置使用困难这 5 项。单个病例不能推算临床准确率。</p></div>'+
   '<label>测试场景<select id="wam-scenario">'+Object.entries(scenarios).map(([k,v])=>'<option value="'+k+'"'+selected(k,mode)+'>'+v+'</option>').join('')+'</select></label></div>'+
   '<details class="wam-script"><summary>查看本次模拟问答　'+src.turns.length+' 轮 · '+src.items.length+' 个考点</summary><ol>'+
   src.turns.map(t=>'<li><b>护生</b>　'+esc(t.q)+'<br><b>'+esc(t.role)+'</b>　'+esc(t.a)+'</li>').join('')+'</ol></details>'+
   '<div class="wam-confirm"><label class="wam-check"><input type="checkbox" id="wam-consent">同意将本场模拟问答和考点经问迹首尔服务器发送至百炼北京地域，依次调用三个模型各一次，按量计费。</label>'+
   '<button type="button" class="wa-btn wa-primary" id="wam-run" data-aim="run" disabled>开始三模型对比</button>'+
   '<button type="button" class="wa-btn" id="wam-stop" data-aim="stop" hidden>停止后续调用</button></div>'+
   '<p id="wam-blocked"></p><div id="wam-status" role="status" aria-live="polite"></div>'+
   '<div id="wam-summary"></div><div class="wam-head"><div><h2>逐项核对</h2><small>模型列和统计保留通过来源校验的原判。本机核对意见另列，展开考点可查看引文。关闭页面前请导出结果。</small></div>'+
   '<div class="wa-tools"><label class="wam-check"><input type="checkbox" id="wam-diff"'+checked(onlyDifferences)+'>只看分歧</label>'+
   '<button type="button" class="wa-btn" id="wam-export" data-aim="export" disabled>导出对比 CSV</button></div></div><div id="wam-rows"></div>';
  display();canRun()
 }
 function proof(item,turns){
  return !!item.quote&&item.a.some(id=>turns.get(id)?.a.includes(item.quote))
 }
 function itemState(item,turns){
  if(!item)return '未返回';
  if((item.quote||item.state==='ok'||item.state==='partial')&&!proof(item,turns))return '原文待核';
  return resultNames[item.state]||'待复核'
 }
 function reference(ids){return ids.length?'第 '+ids.join('、')+' 轮':'—'}
 function records(item){
  const {baseline,turns,runs,src}=trial(),base=baseline.get(item.id);
  const list=[{label:'本地规则',id:'local',status:states[base?.status]||'未评价',value:base?.value||'',why:base?.reason||'',a:base?.evidence||[],q:[],quote:'',asked:'',subject:'',done:true}];
  for(const m of models){
   const run=runs.get(m.id),row=run?.items?.find(t=>t.id===item.id);
   const checked=row&&checkOralEvidence(item,row,src.turns);
   list.push({label:m.label,id:m.id,done:!!run?.items,status:run?.items?itemState(row,turns):run?.status||'未运行',
    audit:checked?.audit?checked:null,
    a:row?.a||[],q:row?.q||[],quote:row?.quote||'',asked:askNames[row?.ask]||'',subject:subjects[row?.subject]||'',value:row?.value||'',why:row?.why||''})
  }
  return list
 }
 function differences(list){
  const done=list.filter(x=>x.done),modelsOnly=done.slice(1);
  const vary=(xs,f)=>new Set(xs.map(f)).size>1;
  return modelsOnly.some(x=>x.audit)||vary(done,x=>x.status)||vary(modelsOnly,x=>x.asked+'|'+x.subject+'|'+x.q.join(',')+'|'+x.a.join(',')+'|'+x.value)
 }
 function display(){
  const {runs,src}=trial();
  const ready=models.filter(m=>runs.get(m.id)?.items).length;
  $m('export').disabled=busy||!ready;
  $m('diff').disabled=!ready;
  $m('status').textContent=busy?(stop?'正在等待本次请求结束，不再发送后续请求。':'正在比较，已完成 '+ready+' / 3 个模型。离开此页将停止后续调用。'):
   ready?'已获得 '+ready+' / 3 个模型的结果。对比结果仅保留在当前页面。':'';
  $m('summary').innerHTML='<div class="wam-results">'+models.map(m=>{
   const r=runs.get(m.id);
   const sufficient=r?.items?.filter(row=>itemState(row,trial().turns)==='资料充分').length;
   const control=r?.items?.filter(row=>Object.hasOwn(src.targets,row.id)&&row.state==='ok'&&
     (mode!=='full'||row.a.includes(src.targets[row.id]))).length;
   const checkLabel=mode==='full'?'引用指定追问且判充分':'缺少明确回答却判充分';
   return '<div><b>'+esc(m.label)+'</b><small>'+esc(m.id)+'</small>'+
    (r?.items?'<strong>资料充分 '+sufficient+' / '+src.items.length+'</strong><small>'+checkLabel+' '+control+' / 5</small><small>输入 '+amount(r.input)+' · 输出 '+amount(r.output)+' · '+money(r.cost)+'</small>':
     '<strong>'+esc(r?.status||'未运行')+'</strong><small>'+esc(r?.error||'—')+'</small>')+'</div>'
  }).join('')+'</div>';
  displayRows()
 }
 function displayRows(){
  const {src,turns}=trial(),visible=[];
  for(const item of src.items){
   const cells=records(item),different=differences(cells);
   if(different===false&&onlyDifferences)continue;
   const lines=[...new Set(cells.flatMap(r=>[...r.a,...r.q,...(r.audit?.q||[])]))].sort((a,b)=>a-b).map(i=>turns.get(i)).filter(Boolean);
   visible.push('<details class="wam-detail"><summary class="wam-line"><b>'+esc(item.name)+'</b>'+
    cells.map(r=>'<span class="'+(r.done?r.status==='资料充分'?'wam-ok':'wam-warn':'wam-pending')+'"><small>'+esc(r.label)+'</small>'+esc(r.status)+'</span>').join('')+'</summary>'+
    '<div class="wam-source">'+(item.minimum?'<p>判读要求　'+esc(item.minimum)+'</p>':'')+
    cells.filter(r=>r.done).map(r=>'<div><b>'+esc(r.label)+'</b><div>'+esc([r.status,r.asked,r.subject,r.id==='local'?'':'提问 '+reference(r.q),'回答 '+reference(r.a)].filter(Boolean).join(' · '))+
     (r.quote?'<p>引文　'+esc(r.quote)+'</p>':'')+(r.value?'<p>提取　'+esc(r.value)+'</p>':'')+'<p>'+esc(r.why)+'</p>'+
     (r.audit?'<p><b>本机核对 · '+esc(resultNames[r.audit.state])+' · '+esc(askNames[r.audit.ask])+'</b>　'+esc(r.audit.audit)+'</p>':'')+'</div></div>').join('')+
    lines.map(t=>'<div><b>第 '+Number(t.id)+' 轮</b><div>护生　'+esc(t.q)+'<br>'+esc(t.role)+'　'+esc(t.a)+'</div></div>').join('')+
    '</div></details>')
  }
  $m('rows').innerHTML=visible.length?'<div class="wam-line wam-labels"><span>考点</span><span>本地规则</span>'+models.map(m=>'<span>'+esc(m.label)+'</span>').join('')+'</div>'+visible.join(''):'<p>暂无可显示的分歧。</p>'
 }
 function exportCsv(){
  const {src,runs}=trial();
  const lines=[['测试场景','问答轮次','应用版本','规则版本','判读版本','模型 ID','请求时间','考点 ID','考点名称','判读状态','提问行为','信息主体','提问轮次','回答轮次','引用原话','提取值','理由','整次输入 Token（仅首项）','整次输出 Token（仅首项）','整次估算费用（元，仅首项）','本机核对状态','本机核对提问行为','本机核对提问轮次','本机核对附注']];
  for(const item of src.items){
   for(const r of records(item)){
    const run=runs.get(r.id);
    const usage=item===src.items[0]&&run?.items?[run.input,run.output,run.cost]:['','',''];
    const audit=r.audit?[resultNames[r.audit.state],askNames[r.audit.ask],r.audit.q.join('、'),r.audit.audit]:['','','',''];
    lines.push([scenarios[mode],src.turns.length,APP_VERSION,RULES_VERSION,run?.version||'',r.id,run?.at||'',item.id,item.name,r.status,r.asked,r.subject,r.q.join('、'),r.a.join('、'),r.quote,r.value,r.why||run?.error||'',...usage,...audit])
   }
  }
  csv('问迹-慢阻肺模型对比-'+mode,lines)
 }
 async function refresh(){
  try{
   const res=await AI.status();
   if(!root.isConnected)return;
   stat=res;config();meter()
  }catch(e){
   if(!root.isConnected)return;
   const msg=errorMessage(e);if(!root.isConnected)return;
   stat=null;config();meter();notice(msg,true)
  }
 }
 async function compare(){
  if(busy||!runAllowed()||!$m('consent').checked)return;
  const {runs,src}=trial();
  if(runs.size&&!confirm('重新比较将替换这个场景的当前结果并重新计费，继续吗？'))return;
  busy=comparing=true;stop=false;runs.clear();onlyDifferences=false;$m('diff').checked=false;
  $m('consent').checked=false;notice();canRun();
  try{
   for(const m of models){
    if(!root.isConnected||stop)break;
    const at=new Date().toISOString();
    runs.set(m.id,{status:'判读中',at});display();
    try{
     const out=await AI.run(m.id,src.items,src.turns);
     if(!root.isConnected)return;
     if(out.model!==m.id||!Array.isArray(out.items)||out.items.length!==src.items.length||
       !src.items.every(x=>out.items.filter(y=>y.id===x.id&&Array.isArray(y.q)&&Array.isArray(y.a)&&typeof y.quote==='string').length===1))
       throw Error('返回的考点未通过核对。');
     runs.set(m.id,{...out,at})
    }catch(e){
     if(!root.isConnected)return;
     runs.set(m.id,{status:'调用失败',error:errorMessage(e),at});
     if([400,401,403,409,429].includes(e.status))break
    }
   }
   if(root.isConnected)await refresh()
  }finally{
   busy=comparing=false;
   if(root.isConnected){display();canRun()}
  }
 }
 async function save(e){
  e.preventDefault();if(!superUser||busy||!stat)return;
  const next=settings();
  const say=text=>{$m('saved').textContent=text};
  if(next.primary===next.secondary)return say('请选择不同的两个模型。');
  if(next.daily>next.limit)return say('每日限额不能超过累计限额。');
  if(!verified&&(next.daily>stat.daily||next.limit>stat.limit))return say('提高限额需要 GitHub 验证。');
  busy=true;canRun();notice();say('正在保存…');
  try{
   const res=await AI.configure(next);if(!root.isConnected)return;
   stat=res;config();meter();say('已保存。');$m('consent').checked=false
  }catch(e){if(root.isConnected){const text=errorMessage(e);if(root.isConnected)say(text)}}
  finally{busy=false;if(root.isConnected)canRun()}
 }
 header();
 await refresh();if(!root.isConnected)return;
 testView();
 root.addEventListener('submit',save);
 root.addEventListener('input',e=>{
  if(superUser&&e.target.closest('#wam-form')){
   $m('saved').textContent=changed()?'尚未保存。':'';
   $m('consent').checked=false;canRun()
  }
 });
 root.addEventListener('change',e=>{
  if(e.target===$m('scenario')&&!busy){mode=e.target.value;onlyDifferences=false;testView()}
  else if(e.target===$m('consent'))canRun();
  else if(e.target===$m('diff')){onlyDifferences=e.target.checked;displayRows()}
 });
 root.addEventListener('click',async e=>{
  const b=e.target.closest('[data-aim]');if(!b||b.disabled)return;
  const action=b.dataset.aim;
  if(action==='stop'){stop=true;b.disabled=true;display();return}
  if(busy)return;
  if(action==='export')exportCsv();
  if(action==='run'){await compare();if(root.isConnected)$m('stop').disabled=false}
  if(action==='refresh'){
   if(changed()&&!confirm('刷新会放弃尚未保存的设置，继续吗？'))return;
   busy=true;canRun();notice();await refresh();busy=false;
   if(root.isConnected){$m('consent').checked=false;canRun()}
  }
 })
}
