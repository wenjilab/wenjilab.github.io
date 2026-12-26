// 只读带角色的逐行文本。话轮编号从 1 开始，原始文本仍由会话单独保存。
function readInterview(raw){
  if(typeof raw!=='string'||!raw.trim())throw Error('请先粘贴问诊文本。');
  if(raw.length>160000)throw Error('单份文本超过 16 万字符，请分段导入并标为片段。');
  const who=/^(?:(护生|学生|护士|医护|护理学生|医学生|问|Q)|(患者|病人|病患|虚拟患者|虚拟病人|模拟患者|答|A|AISP)|(家属|陪护|照护者|家属代述))$/i;
  const time=/^(?:\[\s*\d{1,3}[:：][0-5]\d(?:[:：][0-5]\d)?(?:[.,]\d{1,3})?\s*\]|【\s*\d{1,3}[:：][0-5]\d(?:[:：][0-5]\d)?(?:[.,]\d{1,3})?\s*】|\d{1,3}[:：][0-5]\d(?:[:：][0-5]\d)?(?:[.,]\d{1,3})?(?!\d))\s*/;
  const round=/^(?:第\s*\d+\s*轮|[Tt]\s*\d+|\d+轮|\d+(?=[.、)）:：\s-]))[、.）)\s:：-]*/;
  const role=/^(?:【([^】]{1,12})】|\[([^\]]{1,12})\]|([A-Za-z\u4e00-\u9fff]{1,12}))\s*/;
  const missing=/录音缺失|转写缺失|无法辨认|转写中断|录音中断|未转写|^[（(【\[]?(?:听不清|无应答|无回答|缺失)[）)】\]]?[。.]?$|^[….]+$/;
  const mixed=/(?:^|[\s，,。；;！？!?])(?:护生|学生|护士|医护|护理学生|医学生|患者|病人|病患|虚拟患者|虚拟病人|模拟患者|AISP|家属|陪护|照护者|家属代述|问|答|Q|A|系统|老师|医生|助手|user|assistant)\s*[:：]/i;
  const turns=[],pending=[],errors=[];
  let ambiguous=false,paired=false;
  function push(role,a){
    const q=pending.join(' ');
    if(q&&a)paired=true;
    turns.push({id:turns.length+1,q,a,role});
    pending.length=0;
    if(turns.length>500)throw Error('单份问诊超过 500 轮，请分段导入并标为片段。');
  }
  function issue(n,why){errors.push('第 '+n+' 行'+why)}
  const lines=raw.replace(/^\uFEFF/,'').split(/\r\n?|\n|\u2028|\u2029/);
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim(),n=i+1;
    if(!line||/^(?:第\s*\d+\s*轮|[Tt]\s*\d+)\s*[:：]?$/.test(line))continue;
    if(/[\u0000-\u0008\u000b-\u001f\u007f\ufffd]/.test(line)){issue(n,'含异常字符，请检查 UTF-8 编码');continue}
    const text=line.replace(time,'').replace(round,'').replace(time,'');
    const tag=text.match(role);
    const speaker=tag&&(tag[1]||tag[2]||tag[3]).trim().match(who);
    if(!speaker){issue(n,'未识别说话人或时间标记');continue}
    const rest=text.slice(tag[0].length).replace(time,'');
    if(!/^[:：]/.test(rest)){issue(n,'角色后缺少冒号');continue}
    const body=rest.slice(1).trim();
    if(mixed.test(body)){issue(n,'疑似有多位说话人，请分行');continue}
    if(!body||missing.test(body))ambiguous=true;
    if(speaker[1]){
      if(!body){issue(n,'提问内容为空');continue}
      if(pending.length)ambiguous=true;
      pending.push(body);
    }else{
      if(!body&&!pending.length){issue(n,'发言内容为空');continue}
      push(speaker[3]?'家属':'患者',body);
    }
  }
  if(errors.length)throw Error(errors.slice(0,4).join('。')+(errors.length>4?'。另有 '+(errors.length-4)+' 处待核对':'')+'。请逐行标明“护生：”“患者：”或“家属：”。');
  if(pending.length){ambiguous=true;push('患者','')}
  if(!paired)throw Error('请至少导入一组有护生提问和患者或家属回答的问答。');
  return {turns,ambiguous};
}
