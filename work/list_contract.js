// A checklist carries teaching criteria only. Patient facts stay in case entries.
const EXTRA_CODE=/^X01\.[A-Z0-9_]{1,24}$/;
function validateChecklist(x){
 const ok=(a,t)=>{if(!a)throw Error(t)};
 const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join('|')===keys.split(' ').sort().join('|');
 const text=(s,max,required=false)=>typeof s==='string'&&(!required||s.trim())&&s.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
 // Original snapshots omit both category fields. Never rewrite a frozen record.
 const keys='schema id name dept version items';
 ok((exact(x,keys)||exact(x,keys+' level')||exact(x,keys+' level disease'))&&x.schema==='wenji-checklist/1','请选择问迹标准清单。');
 ok(text(x.id,63,true)&&KEY_OK.test(x.id)&&!x.id.includes('--')&&text(x.version,20,true)&&VER_OK.test(x.version),'请核对清单编号与版本。');
 ok(text(x.name,90,true)&&text(x.dept,80,true),'请填写清单名称与适用专科。');
 if(Object.hasOwn(x,'level')){
  ok(['通用','专科','疾病'].includes(x.level),'请选择清单层级。');
  ok(x.level==='通用'?x.dept.trim()==='通用':x.dept.trim()!=='通用','通用清单的适用专科应为“通用”，专科和疾病清单请填写具体专科。');
  ok(x.level==='疾病'?text(x.disease,100,true):!Object.hasOwn(x,'disease'),'仅疾病清单需要填写适用疾病，最多 100 个字。')
 }
 ok(Array.isArray(x.items)&&x.items.length&&x.items.length<=500,'每份清单需要 1 至 500 项。');
 const codes=new Set(CATALOG.basics.map(i=>i.code)),seen=new Set();
 x.items.forEach((r,index)=>{
  const n='第 '+(index+1)+' 项';
  ok(exact(r,'code name ask minimum source mode row when cue'),n+'字段异常。');
  ok(text(r.code,28,true)&&(codes.has(r.code)||EXTRA_CODE.test(r.code))&&!seen.has(r.code),n+'编号错误或重复。');seen.add(r.code);
  ok(text(r.name,90,true)&&['ask','minimum','when','cue'].every(k=>text(r[k],2000)),n+'名称或说明不正确。');
  ok(text(r.source,10)&&({patient:['direct','opening','broad','follow'],family:['family'],document:['document']})[r.source]?.includes?.(r.mode),n+'资料来源与披露时机不符。');
  ok(CATALOG.forms.some(f=>f.id===r.row),n+'病历栏目无效。');
 });
 return x
}
function checklistExtensions(lists){
 if(lists===undefined)return [];
 if(!Array.isArray(lists)||lists.length>20)throw Error('每份病历最多关联 20 份清单。');
 const ids=new Set(),extra=new Map();
 for(const l of lists){
  validateChecklist(l);
  if(ids.has(l.id))throw Error('同一清单只可关联一个版本。');
  ids.add(l.id);
  for(const r of l.items)if(EXTRA_CODE.test(r.code)){
   if(extra.has(r.code)&&extra.get(r.code).name!==r.name)throw Error('不同清单使用相同的自定义编号 '+r.code+'，请先改号。');
   extra.set(r.code,{id:r.code,code:r.code,name:r.name,source:r.source,rows:[r.row]});
  }
 }
 if(extra.size>500)throw Error('单例限 500 个自定义条目。');
 return [...extra.values()]
}
