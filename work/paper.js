// 只保留评估单的选项标签。模板中的选中状态、患者示例及教学答案均不参与填表。
const paperOptions={
  6:["患者自述", "家属／照护者", "已有记录", "其他"],
  13:["无已知过敏", "药物过敏", "食物过敏", "其他过敏", "资料不详"],
  15:["从不吸烟", "既往吸烟", "目前吸烟", "资料不详"],
  19:["经口进食", "管饲", "肠外营养", "其他", "待核实"],
  20:["与平时相近", "食欲下降", "摄入减少", "其他变化", "待核实"],
  21:["未诉困难", "咀嚼困难", "吞咽／饮水困难", "恶心／呕吐／反流"],
  23:["与平时相近", "便秘", "腹泻", "便失禁", "其他异常"],
  24:["与平时相近", "尿频／急／痛", "排尿困难", "尿失禁", "其他异常"],
  26:["未诉不适", "呼吸困难", "咳嗽", "有痰", "排痰困难"],
  27:["独立活动", "器具辅助", "他人协助", "完全依赖", "待核实"],
  28:["无需协助", "进食", "洗浴／修饰", "穿衣／鞋袜", "其他"],
  30:["与平时相近", "入睡困难", "夜间中断", "醒后疲乏／嗜睡", "其他"],
  32:["无疼痛主诉", "有疼痛主诉", "无法明确表达", "待核实"],
  34:["未诉困难", "视力／听力困难", "理解／表达困难", "记忆／定向变化", "其他"],
  36:["未诉困扰", "担忧／不安", "恐惧", "低落／失落", "其他"],
  44:["未见", "有伤口", "已有压力性损伤", "客观资料未提供"],
  46:["无相关装置", "留置管路", "造口", "其他辅助装置", "待核实"]
};

// The scoring plan selects exam items. The record describes what the patient
// actually disclosed, including answers to questions outside the score sheet.
function recordProof(out){
 const src=assessmentSources.get(out);
 const byId=new Map(out.turns.map(t=>[t.id,t]));
 const facts=src?.clinical||src?.manualOnly?{}:(src?.result||interviewFacts(out.turns)).facts;
 const proof=(f,role,value)=>uniq((f?.evidence||[]).filter(e=>{
  const t=byId.get(e.turn);
  return t?.role===role&&substantiveReply(t.a)&&e.role===role&&e.quote&&t.a.includes(e.quote)&&e.value===value
 }).map(e=>e.turn));
 return {src,byId,facts,proof}
}
function paperCandidates(out,lookup=recordProof(out)){
 const {src,byId,facts,proof}=lookup,extra=[];
 if(!src)return extra;
 if(src.clinical)return src.clinical.extras;
 const covered=new Set(out.rows.map(r=>r.id));
 const decisions=new Map(out.rows.map(r=>[r.code,r]));
 for(const f of Object.values(facts)){
  if(covered.has(f.key)||src.blocked.has(f.key)||!f.value||f.source!=='patient'||!['asked','vol','verified'].includes(f.status))continue;
  // A non-COPD plan uses one item per code. Its scores remain manual. Do not
  // bypass a teacher's review, a withheld field or a different source.
  const item=decisions.get(f.code);
  if(!src.copd&&(src.blocked.has(f.code)||item&&(item.reviewed||item.mode==='closed'||item.source!=='patient'||item.status==='ok')))continue;
  const row=f.rows[0];
  if(!S.forms.has(row)||row>=41&&!['night','hours','flow'].includes(f.key))continue;
  if(f.key==='freq'&&/一支/.test(f.value)||f.key==='tech'&&/操作有困难/.test(f.value)||f.key==='smoke'&&f.value==='既往吸烟')continue;
  const evidence=proof(f,'患者',f.value);
  if(!evidence.length)continue;
  extra.push({id:f.key,code:f.code,name:f.label,row,source:'patient',status:'ok',value:f.value,evidence,turn:byId.get(evidence[0]),supplement:true});
 }
 return extra.sort((a,b)=>a.row-b.row)
}
function assessmentRows(out,selected){
 const lookup=recordProof(out),{byId,facts,proof}=lookup,list=[];
 for(const r of out.rows){
  if((r.status!=='ok'&&!(r.spoken&&r.status==='partial'))||r.mode==='closed'||!Array.isArray(r.evidence)||!r.value||!S.forms.has(r.row)||r.row===58)continue;
  const role=r.source==='patient'?'患者':r.source==='family'?'家属':'';
  if(!role)continue;
  // A multi-turn entry is a sequence of literal replies. Check each
  // citation separately and reject the whole entry if even one is stale.
  const evidence=r.parts ? (Array.isArray(r.parts)&&r.parts.length===r.evidence.length&&
   r.parts.map(x=>x.text).join('　')===r.value&&r.parts.every((x,i)=>{
    const t=byId.get(x.turn);return r.evidence[i]===x.turn&&t?.role===role&&t.a===x.text&&substantiveReply(t.a)
   })?r.evidence:[]) : r.reviewed||r.spoken?r.evidence.filter(id=>{
    const t=byId.get(id);
    return t?.role===role&&(r.spoken?t.a.includes(r.value):t.a===r.value)&&substantiveReply(t.a)
  }):proof(facts[r.id],role,r.value).filter(id=>r.evidence.includes(id));
  if(evidence.length&&r.parts&&r.ai&&!r.reviewed){
   // Leave requests to clarify a question in the transcript, not in the clinical text.
   const parts=r.parts.filter(recordClinicalPart);
   if(parts.length)list.push({...r,parts,value:parts.map(x=>x.text).join('　'),evidence:parts.map(x=>x.turn)})
  }else if(evidence.length&&(!r.ai||r.reviewed||recordClinicalPart({text:r.value})))list.push({...r,evidence})
 }
 for(const r of paperCandidates(out,lookup))if(!selected||selected.has(r.id))list.push(r);
 const order=['duration','breath','cough','sput','oldcolor','color','texture','amount','ease','exert','rest','fever','chest','blood','rescue','relief','relapse','home','history','others','admit','drug','freq','miss','prn','night','hours','flow'];
 const rank=r=>order.includes(r.id)?order.indexOf(r.id):order.length;
 return list.sort((a,b)=>a.row-b.row||rank(a)-rank(b))
}
function recordPrefix(r){
 const short=r.spoken&&!Object.hasOwn(profileFields,r.code)&&r.value.replace(/[。！.，,、\s]/g,'').length<=6;
 return (r.source==='family'?'家属述　':'')+(r.status==='partial'?'〔待补问〕':'')+(short?r.name+'　':'')
}
// A model quotation is a locator. Keep the original citation untouched for
// validation and expand only inside its source reply, never across speakers.
function recordClinicalPart({text}){
 return !/^(?:不好意思[，, ]*)?(?:我)?(?:没明白|没听明白|没听清|没听懂)[，, ]?(?:.{0,6}什么|您说什么|能再说一遍吗)?[？?]$/.test(text.trim())&&
  !/(?:^|[【〔\s，,。；;])(?:教师|考官|评分员|系统|提示词|参考答案|评分标准)(?:提示|指令|要求|备注|补充|点评)?\s*[:：】〕]/.test(text)
}
function recordSensitive(s){
 return /[\n\r【】〔〕]|(?:\d[\s-]*){7}|电话|手机|住址|地址|住在|家在|出生地|床号|身份证|病案号|住院号|姓名|我叫|微信|邮箱|@|\d+号楼|\d+单元|(?:考生|教师|老师|教学|评分|清单|提示词|指令|标准答案|系统|扮演)|(?:患者|家属|护士|医生|护生)\s*[:：]/.test(s)
}
function recordReply(text,t){
 const a=t.a;
 if(!text||a===text||a.length>180||!a.includes(text)||a.indexOf(text)!==a.lastIndexOf(text)||
    recordSensitive(a)||nonPatientClaim(a)||!substantiveReply(a))return text;
 const start=a.indexOf(text),end=start+text.length;
 // Recover a missing negation, qualifier, dose, unit or timing. Stay within
 // the same sentence unless neighbouring observations share a measure.
 const before=a.slice(0,start).split(/[。；;！？!?]/).pop();
 const after=/[。；;！？!?]$/.test(text)?'':a.slice(end).match(/^[^。；;！？!?]*[。；;！？!?]?/)[0];
 let reply=before+text+after;
 const units=/[\d零一二两三四五六七八九十百半]\s*(公斤|千克|斤|毫升|毫克|微克|厘米|分钟|小时|次|片|喷|吸|针|分(?!钟)|kg|m[lLg]|cm|mmHg|%|℃)/gi;
 const measures=s=>new Set([...s.matchAll(units)].map(x=>x[1].toLowerCase().replace(/^(千克|kg)$/,'公斤')));
 const current=measures(reply);
 const numeric=/[\d零一二两三四五六七八九十百半]/;
 // A bare count can refer to unrelated activities in the next sentence.
 // Only join counts across an explicit contrast when the topic is retained.
 const linked=s=>numeric.test(s)&&[...measures(s)].some(x=>current.has(x)&&
   (['公斤','斤','厘米','℃','mmhg'].includes(x)||
     /^(?:今天|昨天|现在|原来|以前|刚才|后来|最近|上次|那时|这次|这回|当时|平时|术前|术后|复查|第.次)/.test(s)&&
     !/(?:吃药|服药|大便|排便|小便|排尿|医院|打针|咳嗽|呕吐|呼吸|心跳)/.test(s)));
 const left=a.slice(0,start-before.length).match(/[^。；;！？!?]+[。；;！？!?]$/)?.[0]||'';
 const right=a.slice(end+after.length).match(/^[^。；;！？!?]+[。；;！？!?]?/)?.[0]||'';
 const caution=/^(?:但(?:是)?|不过|具体|至于|那|这|它|我|到底|什么)*(?:药名|名字|叫什么|叫啥|用量|剂量|规格|几片|多少|剂数|次数|剂型|疗程).{0,12}(?:不[太大]?(?:清楚|知道|记得|确定|好说)|说不|记不|忘了|不详)/;
 const medication=/药|打[过了]?[^。]{0,5}针|注射|输[过了]?液|口服|吸入|毫克|[mg]g/i;
 const linkedDrug=medication.test(reply)&&caution.test(right);
 reply=(linked(left)?left:'')+reply+(linked(right)||linkedDrug?right:'');
 return reply.trim()
}
function recordText(r,out){
 if(!r.ai||r.reviewed||!r.spoken||!out||Object.hasOwn(profileFields,r.code)||/^A0[1-4]\./.test(r.id))return r.value;
 const parts=r.parts||((r.evidence||[]).length===1?[{turn:r.evidence[0],text:r.value}]:[]);
 if(!parts.length)return r.value;
 return parts.filter(recordClinicalPart).map(({turn,text})=>{
  const t=out.turns.find(t=>t.id===turn);
  if(!t||!t.a.includes(text)||(r.source&&t.role!==(r.source==='patient'?'患者':'家属')))return text;
  const reply=recordReply(text,t);
  // Omit introductory courtesy and staff introductions while preserving the
  // original wording of the actual question, including the time window.
  const q=(t.q||'').trim().replace(/^(?:[^。！？?]{0,55}(?:您好|你好|我叫|我是|老师|我知道|请坐|辛苦|谢谢)[^。！？?]{0,55}[。！？?]\s*)+(?=.{3})/,'');
  // Questions stay explicitly labelled. Never infer e.g. a current or
  // previous measurement from one keyword in a comparative question.
  if(!r.askedTurns?.includes(turn)||!q||q.length>90||recordSensitive(q))return reply;
  if(r.id!=='B01.01'&&reply.length<=22&&/[\d零一二两三四五六七八九十百半]/.test(reply)){
   if(/^(?:坐起|坐着|坐位)(?:的时候|时|呢|哪|啊)*[？?]?$/.test(q))return '〔问及坐位〕'+reply;
   if(/^(?:平躺|躺下|躺回|躺着|平卧)(?:的时候|时|呢|哪|啊)*[？?]?$/.test(q))return '〔问及卧位〕'+reply
  }
  const compact=reply.replace(/[，,、。？！!?.\s]/g,'');
  const depends=compact.length<=15&&/^(?:[没有对是不能无好才就嗯会得]|从来|还行|偶尔|都|这个|那个|这些|那些|这[俩两几]|那[俩两几]|这样|那样|一样|跟原来)/.test(compact);
  const quantity=/[\d零一二两三四五六七八九十百半几](?:个)?(?:公斤|千克|斤|分|趟|次|天|年|月|周|礼拜|星期|小时|钟头|回|毫升|毫克|碗|片|步|米|层|吸|喷|滴|针|阵|岁|级|成|kg|mg|ml|%)/i.test(reply);
  if(compact.length<=6||depends||compact.length<=14&&/平常|以前|原来|术[前后]/.test(q)||r.id==='B01.01'&&reply.length<=26||
     quantity&&reply.length<=24&&(
      /[\d一二两三四五六七八九十半]分(?!钟)/.test(reply)||
      /以前|原来|上次|术[前后]|现在|最近|平时|平常|当时|今天|昨天|昨儿|晚上|夜里|夜间|白天|小时|分钟|每|[\d一二两三四五六七八九十半几][个]?[天周年月]|礼拜|星期|几分|十分|多久|要是|如果|什么时候|那[个种次时]|这[个种次时]/.test(q)))
   return '〔问：'+q+'〕答：'+reply;
  return reply
 }).join('　')
}
function paperEntries(out,selected){
 const fields=new Map(),sources=new Set(),identity=new Map(),marks=new Set();
 const add=(row,value)=>{
  if(!fields.has(row))fields.set(row,new Set());
  fields.get(row).add(value)
 };
 const rows=assessmentRows(out,selected);
 const alias={'A01.01':'name','A01.02':'sex','A01.03':'age','A03.02':'spouse'};
 for(const r of rows){
  const role=r.source==='patient'?'患者':'家属',v=r.value;
  sources.add(role);
  const prefix={duration:'本次病程',tech:'吸入装置使用情况　',night:'居家',hours:'居家氧疗　',miss:'吸入药',freq:'日常吸入药　'};
  const key=alias[r.id]||r.id;
  const text=recordPrefix(r)+(r.reviewed?'':prefix[key]||'')+recordText(r,out);
  if(r.row===2&&(role==='患者'||r.spoken)&&['name','age','sex','A01.04','A01.05'].includes(key)&&v.length<=36&&!r.reviewed){
   identity.set(key,v)
  }else if(r.row===4&&['A03.01','A03.03','spouse','A03.04'].includes(key)&&!r.reviewed){
   add(r.row,({spouse:'婚姻状况','A03.01':'职业','A03.03':'文化程度','A03.04':'现住址'})[key]+'　'+text)
  }else if(r.row===6&&r.id==='A04.01'&&role==='患者'&&!r.spoken&&!r.reviewed){add(6,'本人陈述')}
  else add(r.row,text);
  // Only mark specific, affirmative, structured facts. Free text from
  // manual review is shown verbatim without guessing what it means.
  if(r.reviewed||r.source!=='patient')continue;
  const mark=(row,i)=>marks.add(row+'-'+i);
  switch(r.id){
   case 'pen':if(!/无|否认|未|不过敏/.test(v)&&/过敏/.test(v))mark(13,1);break;
   case 'smoke':if(/^从不吸烟/.test(v))mark(15,0);else if(/^既往吸烟/.test(v))mark(15,1);else if(/^目前吸烟/.test(v))mark(15,2);break;
   case 'oral':if(v==='经口进食')mark(19,0);break;
   case 'appetite':if(v==='食欲下降')mark(20,1);break;
   case 'intake':if(/平时的一半|进食量减少|摄入减少/.test(v))mark(20,2);break;
   case 'swallow':if(v==='自述吞咽费力')mark(21,2);break;
   case 'bowel':if(v==='排便与平时相近')mark(23,0);break;
   case 'urine':if(v==='自述排尿无明显变化')mark(24,0);break;
   case 'breath':if(/^(气促|气促加重)$/.test(v))mark(26,1);break;
   case 'cough':if(/^咳嗽/.test(v))mark(26,2);break;
   case 'sput':if(v==='有咳痰')mark(26,3);break;
   case 'ease':if(/排痰困难|需用力咳数次/.test(v))mark(26,4);break;
   case 'toilet':if(v==='如厕途中需他人搀扶')mark(27,2);break;
   case 'bath':if(/洗澡需.+协助/.test(v))mark(28,2);break;
   case 'wake':if(/咳嗽醒/.test(v))mark(30,2);break;
   case 'worry':if(/^担心/.test(v))mark(36,1);break;
  }
 }
 const registration=assessmentSources.get(out)?.registration||{};
 // Keep template metadata separate from evidence-backed statements.
 // Divergent identities must be verified before using the generated header.
 const conflicts=[];
 for(const [code,v] of Object.entries(registration)){
  const key=alias[code]||code;
  if(identity.has(key)&&identity.get(key)!==v)conflicts.push(profileFields[code])
 }
 if(conflicts.length) add(2,'登记与问答的'+conflicts.join('、')+'不一致，请核对身份后填写登记资料。');
 else for(const [code,v] of Object.entries(registration))identity.set(alias[code]||code,v);
 for(const o of out.objective||[])add(o.row,o.text);
 return {fields,sources,identity,marks,registered:!conflicts.length&&!!Object.keys(registration).length}
}
function paperView(out){
 const extra=paperCandidates(out);
 const options=extra.map(c=>'<label class="wp-choice"><input type="checkbox" checked value="'+esc(c.id)+'"><span><strong>'+esc(c.name)+'</strong>　'+esc(c.value)+
  '<small>第 '+c.turn.id+' 轮　'+esc(c.turn.q)+'　'+esc(c.turn.role)+'答　'+esc(c.turn.a)+'</small></span></label>').join('');
 const help=out.rows.some(r=>r.status==='review'||r.status==='partial'||r.status==='skip')?
  ' 资料有疑问时，请在考点明细中复核原话。':'';
 return '<section class="panel block wp-tools"><div class="between wrap"><h2>护理入院评估单</h2><div class="row wrap">'+
  btn('phase','考点明细','','link','detail')+btn('phase','采集草稿','','link','draft')+btn('paperPrint','打印 / 另存 PDF','print','primary')+'</div></div>'+
  '<p>已选登记资料直接填入表头，问答与已调阅的检查结果分开记录。明确但不完整的专科回答标记为“待补问”。未采集、无法核实或相互矛盾的资料留空。'+help+'</p>'+
  '<details class="wp-guide-tools"><summary>打印设置与填写说明</summary><p>请选择 A4 纵向并关闭浏览器页眉和页脚。请逐项核对正文及勾选项。表中未勾选的选项不表示患者否认。问诊自述不能代替入院测量及查体资料。</p></details>'+
  (options?'<details class="wp-supplement"><summary id="wpExtra">核对自动补入的回答　<span id="wpCount">已补入 '+extra.length+' / '+extra.length+' 项</span></summary>'+
   '<p>以下资料来自本次问答原文，不额外计分。取消勾选可从本次打印中移除，切换页面或刷新后恢复。</p><div id="wpExtras">'+options+'</div></details>':'')+
  '</section><div class="wp-report">'+paperSheets(out)+'</div>'
}
document.addEventListener('change',e=>{
 if(!e.target.matches('#wpExtras input'))return;
 const out=analysis(),selected=new Set(Array.from($('wpExtras').querySelectorAll('input:checked'),i=>i.value));
 $('wpCount').textContent='已补入 '+selected.size+' / '+paperCandidates(out).length+' 项';
 $('app').querySelector('.wp-report').innerHTML=paperSheets(out,selected)
});

function paperSheets(out,selected){
 const {fields,sources,identity,marks,registered}=paperEntries(out,selected);
 const guides={
  2:'姓名 '+(identity.get('name')||'________')+'　性别 '+(identity.get('sex')||'____')+'　年龄 '+(identity.get('age')||'____')+'　民族 '+(identity.get('A01.04')||'________')+'　出生地 '+(identity.get('A01.05')||'________')+'　病案号 '+(identity.get('A02.05')||'__________'),
  3:'科室 '+(identity.get('A02.02')||'________')+'　病区／床号 '+(identity.get('A02.03')||'________')+'　入院时间 ______________　方式 ______',
  4:'职业 '+(identity.get('A03.01')||'________')+'　文化程度 '+(identity.get('A03.03')||'________')+'　婚姻状况 '+(identity.get('spouse')||'________')+'　住址 '+(identity.get('A03.04')||'______________'),
  5:'姓名／关系 '+(identity.get('A03.05')||'________________')+'　联系电话 __________________',
  6:identity.has('A04.01')?'病史陈述者 '+identity.get('A04.01'):'',
  7:identity.has('A04.02')?'代述原因 '+identity.get('A04.02'):'',
  41:'T ____ ℃　P ____ 次/分　R ____ 次/分　BP ____/____ mmHg　SpO₂ ____ %',
  42:'身高 ____ cm　体重 ____ kg　BMI ____ kg/m²　测量时间／来源 __________',
  50:'疼痛部位／程度 ____________　自理能力 ____________　工具／时间 ____________',
  51:'压力性损伤风险 ____________　跌倒风险 ____________　评估依据 ______________',
  52:'营养风险 __________________　血栓风险 ____________　评估依据 ______________',
  53:'评估项目 ______________　工具／时间 ______________　结果 __________________',
  58:'记录者签名 ______________　复核者签名 ______________　日期／时间 ______________'
 };
 const line=f=>{
  const values=Array.from(fields.get(f.id)||[]);
  const options=(paperOptions[f.id]||[]).map((label,i)=>{
   const on=marks.has(f.id+'-'+i)||f.id===6&&((i===0&&sources.has('患者'))||(i===1&&sources.has('家属')));
   return '<span class="wp-option"'+(on?' aria-label="已选'+esc(label)+'"':'')+'><i aria-hidden="true" class="wp-box'+(on?' is-marked':'')+'"></i>'+esc(label)+'</span>';
  }).join('');
  const registeredRow=f.id===4&&['A03.01','A03.03','spouse','A03.04'].some(id=>identity.has(id))
   ||f.id===5&&identity.has('A03.05')||f.id===6||f.id===7;
  const style=values.length&&!registeredRow&&f.id!==2&&f.id!==3&&f.id!==5?'':'<div class="wp-guide">'+
   (guides[f.id]?esc(values.length&&f.id===3?guides[3].split('　方式')[0]:values.length&&f.id===5&&!registeredRow?'联系电话 __________________':guides[f.id]):'')+'</div>';
  const text=values.map((v,i)=>esc(v)+(values.length>1&&i<values.length-1&&!/[。！？!?]$/.test(v)?'。':'')).join('');
  const fill=(guides[f.id]?style:'')+(text?'<div class="wp-text">'+text+'</div>':'');
  return '<tr data-field="'+f.id+'"><th scope="row">'+esc(f.title)+'</th><td>'+options+fill+'</td></tr>';
 };
 const sheet=(forms,index)=>{
  let section='';
  const content=forms.map(f=>{
   let heading='';
   if(f.section!==section){
    section=f.section;
    heading='<tr class="wp-section"><th colspan="2">'+esc(section)+'</th></tr>';
   }
   return heading+line(f);
  }).join('');
  return '<section class="wp-sheet wp-part-'+index+'"><table aria-label="护理入院评估单，表'+index+'"><colgroup><col class="wp-key"><col></colgroup>'+
   '<thead><tr><th colspan="2"><div class="wp-heading"><span>问迹　WENJI</span><strong>护理入院评估单</strong><span>模拟教学　需复核</span></div>'+
   '<div class="wp-info"><span>院系／班级 ________________</span><span>学号 ________________</span><span>学生姓名 ______________</span><span>表 '+index+' / 3</span></div></th></tr></thead>'+
   '<tbody>'+content+'</tbody></table>'+
   '<div class="wp-end">'+(registered?'表头含模拟登记资料。':'')+'空白及未勾选项不代表患者否认。请对照原始问答复核。<span>仅供教学使用</span></div></section>';
 };
 const forms=CATALOG.forms;
 return sheet(forms.filter(f=>f.id<19),1)+sheet(forms.filter(f=>f.id>=19&&f.id<41),2)+sheet(forms.filter(f=>f.id>=41),3);
}
function printPaper(){window.print()}

// The authored record and the assessed record have different evidence rules.
// Share one projection between print, preview and copy. Never read a transcript,
// a checklist prompt, the teacher's answer key, or a role's speaking style here.
function authoredRows(q){
 const fields=new Map(),profile=new Map(),d=S.definition(q),h=currentHx(q)||{};
 const selected=S.active(q).filter(c=>c.exam&&S.ready(c));
 const ids=new Set(selected.map(c=>c.id)),chief=S.chiefId(q);
 const add=(key,label,value,group)=>{
  if(!value?.trim())return;
  if(!fields.has(key))fields.set(key,{key,label,group,values:new Set()});
  fields.get(key).values.add(value.trim())
 };
 const form=(row,value)=>{
  const f=S.forms.get(row);
  if(f&&row!==58)add(row,f.title,value,row<19?1:row<41?2:row<50?3:4)
 };
 // Preset prose often repeats several answers. Withhold a paragraph when its
 // supporting selection changes, while retaining separately edited details.
 const preset=d?.id==='copd'&&!d.config?[...S.trials.keys()]:S.recommended(q);
 const omitted=preset.filter(id=>!ids.has(id)).map(id=>S.state(q,id)).filter(c=>c&&
   c.id!==chief&&!c.code.startsWith('A')&&c.code!=='B06.06');
 const oralGap=omitted.some(c=>c.source!=='document');
 const examGap=omitted.some(c=>c.source==='document'&&/^P0[3-8]/.test(c.code));
 const hx=(key,order,label,group,hide=false)=>{
  if(h[key]&&(!hide||Object.hasOwn(q.hxEdit||{},key)))add(order,label,h[key],group)
 };
 if(selected.length||q.hxEdit){
  hx('time',7.5,'评估时点',1);
  hx('onset',9.1,'起病与演变',1,oralGap);
  hx('impact',9.2,'症状与生活影响',1,oralGap);
  hx('history',10.5,'既往与诊治经过',1,oralGap||q.kind==='copd'&&!ids.has('history'));
  hx('concern',35.5,'患者或家属顾虑',2,oralGap);
  if(h.vitals){
   const v=h.vitals.slice();
   // Keep measurements that were verified in step two. If a corresponding
   // preset measurement was removed in step three, skip its derived copy too.
   for(const c of omitted){
    if(c.code==='P02.01')v[0]=v[1]=null;
    if(c.code==='P02.02')v[2]=v[3]=null;
    if(c.code==='P02.03')v[4]=v[5]=null
   }
   add(40.1,'生命体征',hxString(v),3);
   add(40.2,'脉搏血氧',oxygenString(v),3)
  }
  hx('observe',42.1,'一般观察',3,examGap);
  hx('exam',42.2,'体格检查',3,examGap)
 }
 for(const c of selected){
  if(Object.hasOwn(profileFields,c.code)){
   profile.set(c.code,c.value);
   continue
  }
  // The stock COPD main complaint includes the colour of the sputum.
  // If a dependent answer was removed or revised, don't quote the old line.
  if(c.id===chief&&d){
   const stock=teachingOpening(d,q.chief);
   const shorten=stock&&c.value===stock&&(oralGap||h.detached);
   form(c.row,shorten?S.firstLine({...q,teaching:q.teaching||{}},{...c,mode:'opening'}):
    q.entries[c.id]?.value?c.value:c.note||c.value);
   continue
  }
  const text=c.note===c.name+'：'+c.value?c.value:c.note||c.value;
  if(h.vitals&&c.row===41&&c.source==='document'){
   add(41,'测量记录',text,3);
   continue
  }
  form(c.row,(c.source==='family'?'家属述　':'')+text)
 }
 const groups=['一般资料','病史与诊疗经过','护理健康状况','查体、检查与治疗','评估与护理问题'];
 const result=groups.map((title,group)=>({title,group,rows:[]}));
 for(const [code,label] of Object.entries(profileFields)){
  if(profile.has(code))result[0].rows.push({label,value:profile.get(code)})
 }
 for(const item of [...fields.values()].sort((a,b)=>a.key-b.key)){
  const values=[...item.values];
  const value=values.map((s,i)=>i&&!/[。！？!?；]$/.test(values[i-1])?'。'+s:s).join('');
  result[item.group].rows.push({label:item.label,value})
 }
 return result.filter(s=>s.rows.length)
}
function authoredText(q=p()){
 const chapters=authoredRows(q);
 if(!chapters.length)return '';
 return ['护理评估病历　·　模拟教学',...chapters.map(s=>[s.title,...s.rows.map(r=>r.label+'　'+r.value)].join('\n'))].join('\n\n')
}
function authoredRecord(q=p()){
 const chapters=authoredRows(q);
 if(!chapters.length)return '<article id="authoredRecord" class="wa-paper wa-empty">暂无可生成的病历内容。请返回问诊清单，勾选已填写并开放的资料。</article>';
 return '<article id="authoredRecord" class="wa-paper" aria-label="护理评估病历预览">'+
  '<div class="wa-heading"><span>问迹　WENJI</span><h2>护理评估病历</h2><span>模拟教学</span></div>'+
  chapters.map((s,i)=>'<section><h3><span>'+fmt(i+1)+'</span>'+s.title+'</h3><dl'+(s.group===0?' class="wa-profile"':'')+'>'+
   s.rows.map(r=>'<div><dt>'+esc(r.label)+'</dt><dd>'+esc(r.value)+'</dd></div>').join('')+
  '</dl></section>').join('')+'</article>'
}
function printAuthored(){
 if(!authoredText())return inform('请先勾选已填写并开放的资料');
 window.print()
}
