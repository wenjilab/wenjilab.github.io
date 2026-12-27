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

// 教师复核项采用关联回答原文。自动归纳项须能在同一话轮重现，不能只凭提问入表。
function paperEntries(out){
 const turns=out.turns||[],rows=out.rows||[],byId=new Map(turns.map(t=>[t.id,t]));
 const fields=new Map(),sources=new Set(),identity=new Map();
 let facts;
 for(const r of rows){
  if(r.status!=='ok'||r.mode==='closed'||!Array.isArray(r.evidence))continue;
  const role=r.source==='patient'?'患者':r.source==='family'?'家属':'';
  const value=String(r.value||'').trim();
  if(!role||!value||!CATALOG.forms.some(f=>f.id===r.row)||r.row===58)continue;
  const valid=r.evidence.map(id=>byId.get(id)).filter(t=>{
   if(!t||t.role!==role||typeof t.a!=='string')return false;
   const answer=t.a.trim();
   return /[\p{L}\d]/u.test(answer)&&!/录音缺失|转写缺失|无法辨认|转写中断|录音中断|未转写|听不清|无应答|无回答|没有回答|拒答/.test(answer)&&
     !/^[（(【\[]?(?:缺失|沉默|不(?:太)?清楚|不知道|不确定|记不[得清住]|不记得|不想说|不便回答|忘了|嗯+)[）)】\]。！!，,\s]*$/.test(answer);
  });
  if(!valid.length)continue;
  if(!valid.some(t=>t.a.trim()===value)){
   if(role!=='患者')continue;
   if(!facts)facts=extract(turns,false,{explicitHome:true,enabled:rows.map(x=>x.id)}).facts;
   const fact=facts[r.id];
   if(fact?.value!==value||!fact.evidence.some(e=>e.value===value&&valid.some(t=>t.id===e.turn)))continue;
  }
  sources.add(role);
  if(!fields.has(r.row))fields.set(r.row,new Set());
  const text=(role==='家属'?'家属述　':'')+(r.id==='duration'?'本次病程':'')+value;
  if(r.row===2&&role==='患者'&&['name','age','sex'].includes(r.id)&&value.length<=12){
   identity.set(r.id,value)
  }else fields.get(r.row).add(text);
 }
 return {fields,sources,identity};
}

// 从这次对话补录未计分的回答。排除正在复核、未开放及有争议的考点。
// 不读取病例设定值，不向评分记录或其他问诊写入临时的打印选项。
function paperCandidates(out){
 if(!out.turns.length)return [];
 const covered=new Set(out.rows.map(r=>r.id)),codes=new Set(out.rows.map(r=>r.code));
 const basic=new Set(['name','sex','age','arrival','chief']);
 const extra=[];
 const byTurn=new Map(out.turns.map(t=>[t.id,t]));
 const facts=extract(out.turns,false,{explicitHome:true}).facts;
 for(const f of Object.values(facts)){
  if(covered.has(f.key)||codes.has(f.code)||!f.value||f.source!=='patient'||!['asked','vol','verified'].includes(f.status)) continue;
  if(!basic.has(f.key)&&p().kind!=='copd')continue;
  const row=f.rows[0];
  if(!S.forms.has(row)||row>=41)continue;
  const proof=f.evidence.find(e=>{
   const t=byTurn.get(e.turn);
   return t?.role==='患者'&&t.a?.trim()&&e.quote&&t.a.includes(e.quote)&&e.value===f.value
  });
  if(!proof)continue;
  const turn=byTurn.get(proof.turn);
  extra.push({id:f.key,code:f.code,label:f.label,row,source:'patient',status:'ok',value:f.value,evidence:[proof.turn],turn});
 }
 return extra.sort((a,b)=>a.row-b.row)
}
function paperView(out){
 const extra=paperCandidates(out);
 const options=extra.map(c=>'<label class="wp-choice"><input type="checkbox" value="'+esc(c.id)+'"><span><strong>'+esc(c.label)+'</strong>　'+esc(c.value)+
  '<small>第 '+c.turn.id+' 轮　'+esc(c.turn.q)+'　患者答　'+esc(c.turn.a)+'</small></span></label>').join('');
 const help=out.rows.some(r=>r.status==='review'||r.status==='partial'||r.status==='skip')?
  ' 待核实项请先在考点明细中关联原话。':'';
 return '<section class="panel block wp-tools"><div class="between wrap"><h2>护理入院评估单</h2><div class="row wrap">'+
  btn('phase','考点明细','','link','detail')+btn('phase','采集草稿','','link','draft')+btn('paperPrint','打印 / 另存 PDF','print','primary')+'</div></div>'+
  '<p>仅自动填入有原话支持且资料充分的内容。'+help+'</p>'+
  '<details class="wp-guide-tools"><summary>打印设置与填写说明</summary><p>请选择 A4 纵向并关闭浏览器页眉和页脚。系统根据回答人勾选资料来源，其他选项请手工核对。“不清楚”“不记得”等没有明确内容的回答不自动填入评估单。</p></details>'+
  (options?'<details class="wp-supplement"><summary id="wpExtra">核对未计分的回答　<span id="wpCount">已补录 0 / '+extra.length+' 项</span></summary>'+
   '<p>逐条核对原话，勾选后补入下方表格。仅对本次打印预览有效，切换页面后清除，不改变评分。</p><div id="wpExtras">'+options+'</div></details>':'')+
  '</section><div class="wp-report">'+paperSheets(out)+'</div>'
}
document.addEventListener('change',e=>{
 if(!e.target.matches('#wpExtras input'))return;
 const out=analysis(),extra=paperCandidates(out);
 const selected=new Set(Array.from($('wpExtras').querySelectorAll('input:checked'),i=>i.value));
 $('wpCount').textContent='已补录 '+selected.size+' / '+extra.length+' 项';
 const order=['duration','breath','cough','sput','oldcolor','color','texture','amount','ease','exert','rest','fever','chest','blood','home','rescue','relief','relapse'];
 const rank=r=>r.row===10&&order.includes(r.id)?order.indexOf(r.id):order.length;
 const rows=out.rows.concat(extra.filter(r=>selected.has(r.id))).sort((a,b)=>rank(a)-rank(b));
 $('app').querySelector('.wp-report').innerHTML=paperSheets({...out,rows})
});

function paperSheets(out){
 const {fields,sources,identity}=paperEntries(out);
 const guides={
  2:'姓名 '+(identity.get('name')||'________')+'　性别 '+(identity.get('sex')||'____')+'　年龄 '+(identity.get('age')||'____')+'　民族 ________　住院号 __________',
  3:'科室 ________　病区／床号 ________　入院时间 ______________　方式 ______',
  4:'职业 ________　文化程度 ________　婚姻状况 ________　住址 ______________',
  5:'姓名／关系 ________________　联系电话 __________________',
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
   const on=f.id===6&&((i===0&&sources.has('患者'))||(i===1&&sources.has('家属')));
   return '<span class="wp-option"'+(on?' aria-label="已选'+esc(label)+'"':'')+'><i aria-hidden="true" class="wp-box'+(on?' is-marked':'')+'"></i>'+esc(label)+'</span>';
  }).join('');
  const style=values.length&&f.id!==2?'':'<div class="wp-guide">'+(guides[f.id]?esc(guides[f.id]):'')+'</div>';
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
   '<div class="wp-end">空白及未勾选项不代表患者否认。请对照原始问答复核并补充。<span>仅供教学使用</span></div></section>';
 };
 const forms=CATALOG.forms;
 return sheet(forms.filter(f=>f.id<19),1)+sheet(forms.filter(f=>f.id>=19&&f.id<41),2)+sheet(forms.filter(f=>f.id>=41),3);
}
function printPaper(){window.print()}
