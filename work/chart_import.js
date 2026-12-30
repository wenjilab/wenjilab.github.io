// 本机路径不外发。主站管理账号仅在明确确认后提交本次脱敏模拟文本。
const chartImport=(()=>{
 const rows=()=>Array.from($('chartRows').querySelectorAll('[data-item]'));
 const sources=Object.entries(S.sources);
 const mask='〔已遮挡〕';
 const redact=s=>s.replace(/((?:病案号|病历号|住院号|门诊号|证件号|身份证(?:件)?(?:号码?)?|联系电话|电话|手机(?:号码?)?)\s*[：:]?\s*)(?:\+?86[- ]?)?[A-Za-z-]*\d(?:[ -]?\d){3,}[\dXx-]*/g,'$1'+mask)
  .replace(/(^|\D)(?:1[3-9](?:[ -]?\d){9}|\d{17}[\dXx])(?=$|\D)/g,'$1'+mask);
 const sensitive=s=>redact(s)!==s;
 const message=text=>{$('chartError').textContent=text};
 const body=()=>$('pop').querySelector('.modalbody');
 const needsCheck=r=>!r.selected||r.quote.length>2000||r.quote.includes(mask);
 const onMain=()=>online&&location.origin==='https://wenjilab.com';
 const actor=()=>{
  const a=adminUI.identity();
  return onMain()&&a.active&&['10000','10001'].includes(a.uid)?a.uid:''
 };
 const cloud=()=>$('chartAI').checked;
 const cap=()=>cloud()?10000:30000;
 const cached=()=>!!$('chartRows').children.length&&$('chartRows').dataset.method===(cloud()?'cloud':'local');
 const analyzeBtn=()=>$('pop').querySelector('[data-a="chartAnalyze"]');
 function cloudSensitive(raw){
  const s=raw.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'');
  return sensitive(s)||/(?:1[3-9]\d{9}|\d{17}[\dXx]|[\w.-]+@[\w.-]+\.[a-z]{2,}|sk-[\w-]{12,})/i.test(s.replace(/[ \t-]/g,''))||
   /sk-[\w-]{12,}|(?:病案号|病历号|住院号|门诊号|身份证号?|证件号|电话|手机|联系方式|医保号)[ \t]*:?[ \t]*[+\w(]*\d/i.test(s)||
   /(?:姓名|患者名|联系人|家庭地址|住址|联系地址|现住地|工作单位|地址)[ \t]*:?[ \t]*(?!已脱敏|已遮挡|未提供|不详|未知)[\u3400-\u9fff\w]/.test(s)
 }
 function open(){
  const admin=actor();
  modal('导入病历',
   '<div id="chartStart">'+
    '<div class="ci-methods" role="radiogroup" aria-label="匹配方式">'+
     '<label><input type="radio" id="chartAI" name="chartMethod" '+(admin?'checked':'disabled')+'><span><strong>模型识别</strong><small>'+(admin?'按语义匹配症状及问诊要点':onMain()?'请先登录主站教学管理':'仅限问迹主站管理账号')+'</small></span></label>'+
     '<label><input type="radio" id="chartOffline" name="chartMethod" '+(admin?'':'checked')+'><span><strong>本机匹配</strong><small>按栏目和关键词匹配，不上传原文</small></span></label>'+
    '</div>'+
    '<div class="ci-line"><label for="chartRaw">脱敏病历原文</label><div class="ci-actions">'+
     '<input id="chartFile" type="file" accept=".txt,text/plain" hidden><button type="button" id="chartRead" class="btn link" title="仅支持 UTF-8 编码的 .txt 文件">'+icon('folder')+'打开 TXT</button>'+
     btn('chartExample','填入示例','file','link')+'</div></div>'+
    '<textarea id="chartRaw" rows="10" aria-describedby="chartHint" autocomplete="off" spellcheck="false" placeholder="粘贴病历原文或打开 UTF-8 编码的 TXT 文件。保留主诉、现病史、过敏史等栏目标题，有助于匹配问诊要点。"></textarea>'+
    '<div class="ci-line ci-trace"><span id="chartHint" role="status">请先删除真实姓名、住址及身份信息。</span><span id="chartLength">0 / 30,000</span></div>'+
    '<div id="chartNotice" hidden><p>仅用于模拟教学。点击“识别并匹配”后，病历原文将经问迹主站发往阿里云百炼（北京），由后台主模型识别。请先删除姓名、地址、联系人等可识别信息。关闭窗口不能撤销已提交的调用。</p>'+
     '<label><input id="chartConsent" type="checkbox"><span>已核实为脱敏模拟病历，同意本次发送并按用量计费</span></label></div>'+
   '</div>'+
   '<div id="chartReview" hidden>'+
    '<div id="chartSummary"></div>'+
    '<div class="ci-meta"><label>病历名称<input class="wide" id="chartTitle" maxlength="100" autocomplete="off" required></label>'+
    '<label>科室<input class="wide" id="chartDept" maxlength="80" autocomplete="off" placeholder="选填"></label></div>'+
    '<div class="ci-toolbar">'+
     '<div class="ci-line"><strong id="chartFound"></strong>'+
     '<label class="ci-toggle" hidden><input id="chartSymptoms" type="checkbox"><span id="chartSymptomsText"></span></label>'+
     '<label class="ci-toggle"><input id="chartFilter" type="checkbox"><span id="chartFilterText"></span></label>'+
     '<button type="button" id="chartCompare" aria-expanded="false" aria-controls="chartOriginal">'+icon('file')+'<span>对照原文</span></button></div>'+
     '<div id="chartOriginal" tabindex="0" aria-label="病历原文" hidden></div>'+
     '<div class="ci-columns" aria-hidden="true"><span>问诊要点</span><span>病历内容（可编辑）</span><span>资料来源</span></div>'+
    '</div>'+
    '<div id="chartRows"></div>'+
    '<p class="ci-tip">未匹配的要点可在问诊清单中补充。查体和病历资料不计入问诊评分。</p>'+
   '</div>',
   '<span id="chartError" role="alert"></span><span id="chartLocal" role="status"></span><span id="chartCount" role="status"></span>'+
   btn('close','取消')+btn('chartBack','上一步')+btn('chartAnalyze','匹配问诊要点','arrowRight','primary')+btn('chartApply','核对一般信息','arrowRight','primary'),
   'chart-import');
  $('chartTitle').value='导入病历 · '+(Array.from(spaces.keys()).filter(id=>id.startsWith('import-')).length+1);
  $('chartRead').addEventListener('click',()=>$('chartFile').click());
  $('chartFile').addEventListener('change',readFile);
  for(const key of ['chartAI','chartOffline'])$(key).addEventListener('change',()=>{
   $('chartConsent').checked=false;message('');syncMethod();
  });
  $('chartConsent').addEventListener('change',()=>{message('');syncMethod()});
  $('chartRaw').addEventListener('input',e=>{
   const field=e.target;
   if(!e.isComposing&&e.inputType!=='insertText')maskNumbers(field);
   const n=field.value.length;
   $('chartConsent').checked=false;
   $('chartRows').replaceChildren();$('chartOriginal').replaceChildren();showOriginal(false);
   syncMethod();
   message(n>cap()?(cloud()?'模型识别限 1 万字，可缩短原文或选择本机匹配。':'原文超过 3 万字，请缩短后再匹配。'):'')
  });
  $('chartRaw').addEventListener('blur',e=>{if(e.target===$('chartRaw')&&e.target.value.length<=30000)maskNumbers(e.target)});
  $('chartRows').addEventListener('change',count);
  $('chartRows').addEventListener('focusin',e=>highlight(e.target.closest('[data-item]')));
  $('chartRows').addEventListener('input',e=>{
   if(e.target.matches('textarea')){e.target.removeAttribute('aria-invalid');message('')}
  });
  for(const id of ['chartFilter','chartSymptoms'])$(id).addEventListener('change',()=>{
   if($(id).checked)$(id==='chartFilter'?'chartSymptoms':'chartFilter').checked=false;
   count();body().scrollTop=0;
   highlight($('chartRows').querySelector('[data-item]:not([hidden])'))
  });
  $('chartCompare').addEventListener('click',()=>showOriginal($('chartOriginal').hidden));
  back()
 }
 function syncMethod(busy=false){
  const ai=cloud(),reuse=cached(),charge=ai&&!reuse,go=analyzeBtn(),len=$('chartRaw').value.length;
  $('chartNotice').hidden=!charge;
  $('chartRaw').readOnly=busy;
  for(const key of ['chartConsent','chartRead','chartOffline','chartFile'])$(key).disabled=busy;
  $('chartAI').disabled=busy||!actor();
  $('pop').querySelector('[data-a="chartExample"]').disabled=busy;
  $('chartLength').textContent=len.toLocaleString('zh-CN')+' / '+cap().toLocaleString('zh-CN');
  $('chartLength').classList.toggle('ci-over',len>cap());
  go.disabled=busy||charge&&!$('chartConsent').checked;
  go.innerHTML=icon('arrowRight')+(busy?'识别中…':reuse?'继续核对':ai?'识别并匹配':'匹配问诊要点');
  $('chartLocal').innerHTML=icon(busy?'clock':'shield')+(busy?'正在匹配原文，请稍候…':reuse?'保留上一步的修改':ai?'确认后发送，仅导入勾选项':'仅在本机匹配，原文不单独保存');
 }
 function maskNumbers(field){
  const cleaned=redact(field.value);
  if(field.value!==cleaned){field.value=cleaned;$('chartConsent').checked=false;syncMethod()}
  const hidden=cleaned.includes(mask);
  $('chartHint').classList.toggle('ci-over',hidden);
  $('chartHint').textContent=hidden?'已遮挡疑似电话或证件号，请再次检查脱敏情况。':'请先删除真实姓名、住址及身份信息。';
  $('chartLength').textContent=cleaned.length.toLocaleString('zh-CN')+' / '+cap().toLocaleString('zh-CN')
 }
 async function readFile(e){
  const field=$('chartRaw'),picker=e.target,file=picker.files[0];
  picker.value='';
  if(!file)return;
  if(!/\.txt$/i.test(file.name))return message('请选择 UTF-8 编码的 TXT 文件。');
  if(file.size>120003)return message('文件过大，请将病历缩短到 3 万字以内。');
  let content;
  try{content=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())}
  catch{if(field===$('chartRaw'))message('读取失败，请另存为 UTF-8 编码的 TXT 文件。');return}
  if(field!==$('chartRaw')||$('chartStart').hidden||field.readOnly)return;
  if(content.includes('\0'))return message('请使用 UTF-8 编码的纯文本文件。');
  if(!content.trim())return message('文件内容为空，请重新选择。');
  if(content.length>30000)return message('原文超过 3 万字，请缩短后再匹配。');
  if(field.value.trim()&&!window.confirm('使用所选文件替换当前病历原文？'))return;
  field.value=content;field.dispatchEvent(new Event('input'));field.focus();field.setSelectionRange(0,0)
 }
 function example(){
  const raw=$('chartRaw');
  if(raw.value.trim()&&!window.confirm('用教学示例替换当前输入内容？'))return;
  // 从评价示例 B 的患者回答中摘编。
  raw.value='年龄：72岁。\n主诉：咳嗽、气喘加重3天。\n现病史：平时咳白痰，近3天痰色变黄，黏稠，痰量不清。活动后气喘，坐位休息后缓解。无发热，否认胸痛、咯血。\n既往史：5年前确诊慢阻肺，平时每日使用长效吸入药。\n过敏史：青霉素过敏，表现为全身红疹、瘙痒。否认食物过敏。\n个人史：既往吸烟30年，每日1包，已戒烟5年。';
  raw.dispatchEvent(new Event('input'));raw.focus()
 }
 function step(check){
  $('chartStart').hidden=check;$('chartReview').hidden=!check;$('chartLocal').hidden=check;
  $('pop').classList.toggle('ci-review',check);
  for(const key of ['chartBack','chartApply','close','chartAnalyze']){
   $('pop').querySelector('.modalfoot [data-a="'+key+'"]').hidden=check!==['chartBack','chartApply'].includes(key)
  }
  $('dialogHeading').innerHTML='导入病历<span class="ci-progress">'+
   ['病历原文','核对要点'].map((label,i)=>'<span'+(i===Number(check)?' aria-current="step"':'')+'><b>'+(i+1)+'</b>'+label+'</span>').join('')+'</span>';
  $('chartCount').textContent='';message('');body().scrollTop=0;
  if(check){
   count();
   $('chartTitle').focus({preventScroll:true});$('chartTitle').select()
  }else $('chartRaw').focus({preventScroll:true})
 }
 function back(){syncMethod();step(false)}
 function item(r){
  const b=S.basics.get(r.code),fixed=b.source==='document',source=fixed?'document':r.source;
  const concealed=r.quote.includes(mask),uncertain=needsCheck(r),name=esc(b.name);
  return '<article data-item="'+esc(r.code)+'" data-check="'+Number(uncertain)+'" data-symptom="'+Number(isSymptom(r))+'">'+
   '<label class="ci-point" title="'+esc(r.code+' · '+r.reason)+'"><input type="checkbox" '+(uncertain?'':'checked')+'>'+
    '<span>'+name+(uncertain?'<small>待核实 · '+esc(concealed?'含已遮挡内容':r.reason.replace(/，需复核$/,'').replace('内容需复核','请核对上下文'))+'</small>':'')+'</span></label>'+
   '<textarea rows="1" aria-label="'+name+'的病历内容" spellcheck="false" autocomplete="off">'+esc(r.quote)+'</textarea>'+
   '<select aria-label="'+name+'的来源" '+(fixed?'disabled title="客观资料不计入问诊得分"':'')+'>'+opt(sources,source)+'</select></article>'
 }
 function isSymptom(r){
  // 与资料采集提纲中的口述症状、功能表现分组一致，不推断疾病或阳性。
  return r.source!=='document'&&/^(B0[12347]|[FGHIJK])/.test(r.code)
 }
 async function requestChart(raw,current){
  // 旧版后台或未启用的服务只能收到不含病历的状态请求。
  const cfg=await WenjiAI.status();
  if(!current())return;
  if(cfg.chartVersion!=='wenji-chart-1'||!cfg.enabled||!cfg.configured)throw Error('模型导入暂未就绪。');
  const requestId=Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
  const {job}=await WenjiAI.api('chart',{raw,consent:true,requestId});
  if(typeof job!=='string'||!/^[0-9a-f]{64}$/.test(job))throw Error('模型任务编号异常，请在模型管理核对用量。');
  const until=Date.now()+185000;
  while(current()){
   await new Promise(resolve=>setTimeout(resolve,1250));
   if(!current())return;
   if(Date.now()>until)throw Error('模型识别超时，请在模型管理核对用量。');
   const result=await WenjiAI.api('result',{job});
   if(!result.pending)return chartModelMatches(raw,result)
  }
 }
 async function review(){
  const field=$('chartRaw');
  if(!field||field.readOnly||$('chartStart').hidden)return;
  maskNumbers(field);
  const raw=field.value.trim();
  if(!raw)return message('请先粘贴已脱敏的病历。');
  if(field.value.length>cap())return message(cloud()?'模型识别限 1 万字，可缩短原文或选择本机匹配。':'原文超过 3 万字，请缩短后再匹配。');
  if(sensitive(raw))return message('可能含电话或证件编号，请先脱敏。');
  if(cached())return step(true);
  const ai=cloud();
  let info;
  if(ai){
   const uid=actor();
   if(!uid)return message('请在主站登录教学管理，或选择本机匹配。');
   if(!$('chartConsent').checked)return message('请先确认本次病历已脱敏。');
   if(cloudSensitive(raw))return message('内容疑似含身份资料、联系方式或密钥，请删除后再识别。');
   const current=()=>field===$('chartRaw')&&field.isConnected&&field.value.trim()===raw&&cloud()&&uid===actor();
   message('');syncMethod(true);
   try{
    info=await requestChart(raw,current);
    if(!current()||!info)return;
   }catch(e){
    if(current())message((e.status||e.message.startsWith('模型')?e.message:'模型服务暂时不可用，请核对后台用量。')+' 原文已保留，可切换本机匹配。');
    return
   }finally{
    if(field.isConnected){$('chartConsent').checked=false;syncMethod()}
   }
  }
  const list=ai?info.matches:matchChart(raw);
  if(!list.length)return message(ai?'模型未找到能与原文核对的要点。原文已保留，可切换本机匹配。':
    raw.includes(mask)?'已遮挡疑似号码，请补充脱敏的病历原文。':'未匹配到要点。请补充栏目名或改用自建病历。');
  $('chartOriginal').textContent=raw;
  $('chartRows').dataset.method=ai?'cloud':'local';
  $('chartRows').innerHTML=list.map(item).join('');
  rows().forEach((row,i)=>row.citations=list[i].pieces||[list[i].quote]);
  const n=list.filter(needsCheck).length,ns=list.filter(isSymptom).length;
  $('chartFound').textContent='匹配 '+list.length+' 项';
  $('chartSummary').textContent=(ai?info.model+' · 本次估算 ¥'+info.cost.toFixed(5)+(info.discarded?' · 已过滤 '+info.discarded+' 条重复或无效摘录':''):'本机匹配')+
    '。核对勾选项和来源后生成新病历，不覆盖现有内容。';
  $('chartFilterText').textContent='仅看待核实（'+n+'）';
  $('chartFilter').parentElement.hidden=!n;$('chartFilter').checked=false;
  $('chartSymptomsText').textContent='症状与功能（'+ns+'）';
  $('chartSymptoms').parentElement.hidden=!ns;$('chartSymptoms').checked=false;
  showOriginal(false);step(true);
  if(ai)showOriginal(true)
 }
 // 光标所在行与原文联动。始终使用原始摘录定位，即使用户已改写内容。
 function showOriginal(visible){
  $('chartOriginal').hidden=!visible;
  $('chartCompare').setAttribute('aria-expanded',String(visible));
  $('chartCompare').querySelector('span').textContent=visible?'收起原文':'对照原文';
  if(visible)highlight($('chartRows').querySelector('[data-item]:not([hidden])'))
 }
 function highlight(row){
  const box=$('chartOriginal');
  if(box.hidden||!row)return;
  const raw=$('chartRaw').value.trim(),nodes=[];
  let end=0,first;
  for(const quote of row.citations){
   const pos=raw.indexOf(quote);
   if(pos<end||!quote)continue;
   const mark=document.createElement('mark');mark.textContent=quote;
   first=first||mark;nodes.push(raw.slice(end,pos),mark);end=pos+quote.length
  }
  box.replaceChildren(...nodes,raw.slice(end));
  if(first)box.scrollTop=first.offsetTop-(box.clientHeight-first.offsetHeight)/2
 }
 function count(){
  let n=0;
  for(const row of rows()){
   row.hidden=($('chartFilter').checked&&row.dataset.check==='0')||($('chartSymptoms').checked&&row.dataset.symptom==='0');
   if(row.querySelector('input').checked)n++;
  }
  $('chartCount').textContent='已选 '+n+' 项';
  $('pop').querySelector('[data-a="chartApply"]').disabled=!n;
  message('')
 }
 function apply(){
  const title=$('chartTitle').value.trim(),dept=$('chartDept').value.trim();
  if(!title){$('chartTitle').focus();return message('请填写病历名称。')}
  if(sensitive(title)||sensitive(dept)){
   $(sensitive(title)?'chartTitle':'chartDept').focus();
   return message('请删除病历名称或科室中的可识别信息。')
  }
  const q=S.create('custom',title);q.department=dept;q.importedChart=true;
  for(const row of rows()){
   if(!row.querySelector('input').checked)continue;
   const area=row.querySelector('textarea'),value=area.value.trim(),src=row.querySelector('select').value;
   if(!value||value.length>2000||sensitive(value)||value.includes(mask)){
    $('chartFilter').checked=$('chartSymptoms').checked=false;count();area.setAttribute('aria-invalid','true');
    area.focus({preventScroll:true});area.scrollIntoView({block:'center'});
    return message(!value?'请补充所选内容或取消勾选。':value.length>2000?'每项最多 2,000 字，请精简内容。':'请删除号码或遮挡标记，或取消该项。')
   }
   S.write(q,row.dataset.item,{exam:true,mode:src==='patient'?'direct':src,source:src,value});
  }
  const n=Object.keys(q.entries).length;
  if(!n)return message('请至少选择一项。');
  const id='import-'+newKey();
  spaces.set(id,makeWork(q));caseChange(id);
  inform('已将 '+n+' 项导入新病历，请先确认一般信息。')
 }
 return {open,example,review,back,apply}
})();
$('pop').addEventListener('cancel',()=>{if($('pop').classList.contains('chart-import'))shut()});
