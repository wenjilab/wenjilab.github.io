// Search only the provided fields, without joining different complaint variants.
const CaseSearch=(()=>{
 const clean=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]+/gu,'');
 // Match complete specialty spellings only. Substrings like "erke" also occur
 // in "xinshengerke", and short codes are reserved for clinical aliases.
 const specialtyPinyin=new Map([
  ['呼吸与危重症医学科','huxiyuweizhongzhengyixueke'],['消化内科','xiaohuaneike'],['心血管内科','xinxueguanneike'],
  ['内分泌科','neifenmike'],['神经内科','shenjingneike'],['肾内科','shenneike'],['血液内科','xueyeneike'],
  ['肝病科','ganbingke'],['感染科','ganranke'],['风湿免疫科','fengshimianyike'],['老年医学科','laonianyixueke'],
  ['骨科','guke'],['普通外科','putongwaike'],['肝胆胰外科','gandanyiwaike'],['胃肠外科','weichangwaike'],
  ['结直肠外科','jiezhichangwaike'],['泌尿外科','miniaowaike'],['神经外科','shenjingwaike'],
  ['胸外科','xiongwaike'],['心脏外科','xinzangwaike'],['血管外科','xueguanwaike'],['乳腺外科','ruxianwaike'],
  ['甲状腺外科','jiazhuangxianwaike'],['烧伤整形科','shaoshangzhengxingke'],['妇科','fuke'],['产科','chanke'],
  ['生殖医学科','shengzhiyixueke'],['儿科','erke'],['新生儿科','xinshengerke'],['耳鼻咽喉科','erbiyanhouke'],
  ['眼科','yanke'],['口腔科','kouqiangke'],['皮肤科','pifuke'],['变态反应科','biantaifanyingke'],
  ['急诊科','jizhenke'],['重症医学科','zhongzhengyixueke'],['麻醉与围术期医学科','mazuiyuweishuqiyixueke'],
  ['临床营养科','linchuangyingyangke'],['康复医学科','kangfuyixueke'],['疼痛科','tengtongke'],
  ['肿瘤科','zhongliuke'],['精神科','jingshenke'],['职业病科','zhiyebingke'],
  // Alternative names provided by the catalog's existing department aliases.
  ['基本外科','jibenwaike'],['肝胆外科','gandanwaike'],['肝外科','ganwaike'],['呼吸科','huxike'],
  ['妇产科','fuchanke'],['麻醉科','mazuike'],['过敏科','guominke'],['肿瘤内科','zhongliuneike'],
  ['耳鼻喉科','erbihouke'],['风湿科','fengshike']
 ]);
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
    else if(penalty&&specialtyPinyin.get(field)===q)score=100;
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
