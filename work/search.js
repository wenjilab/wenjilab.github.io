// Search only the provided fields, without joining different complaint variants.
const CaseSearch=(()=>{
 const clean=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
 // Unrestricted one-character differences turn 高血脂 into 高血压 or even
 // 胰腺癌 into 胰腺炎. Limit substitutions to common input errors.
 const sounds=new Map();
 const commonInputs=[
  '肺飞费非斐菲废','炎严言延沿研岩盐','压亚鸭圧呀','病并冰兵','糖唐塘','尿鸟',
  '阑兰蓝栏','尾委伟','阻组祖','慢漫','血雪','脑恼','梗耿','肾甚','骨谷',
  '折哲','脉麦','痛通','肠长常','胃位魏','胆旦','心新','肝干','胸凶','膜模',
  '栓拴','瘤流','咳科刻','疹诊','喘舛传船','癌矮','鼻比','息吸','衰摔','甲假',
  '状壮','腺线','节结','咽烟','腰要','疡阳','颈井','嗽搜','癫颠','痫闲'
 ];
 for(const group of commonInputs)for(const c of group)sounds.set(c,group);
 function close(q,value,allowEdit){
  if(q.length<2||q.length>30||!/^\p{Script=Han}+$/u.test(q))return 0;
  for(let i=0;i<=value.length-q.length;i++){
   let j=0;
   while(j<q.length&&value[i+j]===q[j])j++;
   if(j===q.length)continue;
   if(sounds.get(q[j])?.includes(value[i+j])&&value.startsWith(q.slice(j+1),i+j+1))
    return value.length===q.length?60:50;
   if(allowEdit&&q.length>=3&&j+1<q.length&&value[i+j]===q[j+1]&&value[i+j+1]===q[j]&&value.startsWith(q.slice(j+2),i+j+2))return 30
  }
  if(allowEdit&&q.length>=3&&/(.)\1/u.test(q)&&value.includes(q.replace(/(.)\1/u,'$1')))return 30;
  return 0
 }
 function rank(query,names,context=[],allowEdit=false){
  if(!query.trim())return 1;
  const q=clean(query);
  if(!q)return 0;
  const shortCode=/^[a-z0-9]{1,2}$/.test(q);
  let best=0;
  for(const [fields,penalty] of [[names,0],[context,8]]){
   for(const raw of fields){
    const field=clean(raw);
    if(!field)continue;
    // 肠胃炎 is searchable as a whole, but is not an alias for 胃炎.
    if(field==='肠胃炎'&&q.length===2&&q[0]==='胃'&&sounds.get('炎').includes(q[1]))continue;
    let score=0;
    if(field===q)score=raw===names[0]?105:100;
    else if(!shortCode&&field.includes(q))score=field.startsWith(q)?90:80;
    else if(best<60&&!shortCode)score=close(q,field,allowEdit&&!penalty);
    best=Math.max(best,score-penalty)
   }
  }
  if(!best&&/\s/.test(query.trim())){
   const terms=query.trim().split(/\s+/u);
   if(terms.length<=5&&terms.every(term=>clean(term).length>=2)){
    const scores=terms.map(term=>rank(term,names,context,allowEdit));
    if(scores.every(Boolean))best=Math.min(...scores)
   }
  }
  return best
 }
 function ranked(items,score){
  const hits=items.map(item=>({item,score:score(item)})).filter(h=>h.score>0);
  hits.sort((a,b)=>b.score-a.score);
  const cutoff=hits[0]?.score>=42?42:1;
  return hits.filter(h=>h.score>=cutoff).map(h=>h.item)
 }
 return {rank,ranked}
})();
