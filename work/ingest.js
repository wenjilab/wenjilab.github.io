const interviewHeaders=(()=>{
  const who=/^(?:(护生|学生|护士|医护|护理学生|医学生|实习护士|护理实习生|学员|考生|我|用户|user|问|Q)|(患者|病人|病患|虚拟患者|虚拟病人|模拟患者|标准化病人|AISP患者|AI患者|智能患者|答|A|AISP)|(家属|陪护|照护者|家属代述))$/i;
  const stamp=/(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}[T\s]+)?\d{1,3}[:：][0-5]\d(?:[:：][0-5]\d)?(?:[.,]\d{1,3})?(?!\d)/.source;
  const time=new RegExp('^(?:\\[\\s*'+stamp+'\\s*\\]|【\\s*'+stamp+'\\s*】|'+stamp+')\\s*');
  const round=/^(?:第\s*\d+\s*轮|[Tt]\s*\d+|\d+轮|\d+(?=[.、)）:：\s-]))[、.）)\s:：-]*/;
  const role=/^(?:【([^】]{1,12})】|\[([^\]]{1,12})\]|([A-Za-z\u4e00-\u9fff]{1,12}))\s*/;
  return {who,time,round,role};
})();

// 教学示范不是问答证据。仅清除带专用标记的提示，保留原行号、
// 原始会话和学生之后真正说出的问句，未标记的自然语言原样保留。
function withoutPracticeHints(raw){
  const marker=/[【\[]\s*练习提示\s*(?:[】\]]|[：:])/;
  if(!raw.includes('练习提示'))return raw;
  const {who,time,round,role}=interviewHeaders;
  return raw.replace(/[^\r\n\u2028\u2029]+/g,line=>{
    const offset=line.search(marker);
    if(offset<0)return line;
    const before=line.slice(0,offset).trimEnd();
    const text=before.trimStart().replace(time,'').replace(round,'').replace(time,'');
    if(!text)return '';
    const tag=text.match(role);
    if(tag){
      const name=(tag[1]||tag[2]||tag[3]).trim(),speaker=name.match(who);
      const rest=text.slice(tag[0].length).replace(time,'');
      if((speaker||/^(?:系统|助手|老师|教师|考生|assistant)$/i.test(name))&&/^[:：]?$/.test(rest))return '';
      if(speaker?.[1])return line;
    }
    // AISP may append a marked hint to the answer or an examination result.
    return /[“‘"']$/.test(before)?line:before;
  });
}

// 只读带角色的逐行文本。话轮编号从 1 开始，原始文本仍由会话单独保存。
function readInterview(raw){
  if(typeof raw!=='string'||!raw.trim())throw Error('请先粘贴问诊文本。');
  if(raw.length>160000)throw Error('单份文本超过 16 万字符，请分段导入并标为片段。');
  const {who,time,round,role}=interviewHeaders;
  const missing=/录音缺失|转写缺失|无法辨认|转写中断|录音中断|未转写|^[（(【\[]?(?:听不清|无应答|无回答|缺失)[）)】\]]?[。.]?$|^[….]+$/;
  const mixed=/(?:^|[\s，,。；;！？!?])(?:护生|学生|护士|医护|护理学生|医学生|实习护士|护理实习生|学员|考生|我|用户|患者|病人|病患|虚拟患者|虚拟病人|模拟患者|标准化病人|AISP患者|AI患者|智能患者|AISP|家属|陪护|照护者|家属代述|问|答|Q|A|系统|老师|医生|助手|user|assistant)\s*[:：]/i;
  const turns=[],pending=[],errors=[],objective=[];let lastRequest="";
  let ambiguous=false,paired=false;
  function push(role,a){
    const q=pending.join(' ');
    if(q&&a)paired=true;
    turns.push({id:turns.length+1,q,a,role});
    pending.length=0;
    if(turns.length>500)throw Error('单份问诊超过 500 轮，请分段导入并标为片段。');
  }
  function issue(n,why){errors.push('第 '+n+' 行'+why)}
  function requested(q,tag){
    const parts=tag.split(/[｜|]/),label=parts.at(-1).trim();
    if(!label||!/查|诊|观察|看|测|量|评估|监测|读|调阅|阅|核对|示范|演示|血压|血氧|体温|脉搏|心率|生命体征|化验|报告|检查|SpO/i.test(q))return false;
    if(parts.length>1){
      const past=/入院时|入院前|刚入院|来院时|既往|过去|当时|之前|初诊|一周前|上次/;
      if(past.test(parts[0])&&!past.test(q)&&!/入院|来院|历史|以前|原来/.test(q))return false;
      if(/当前|现在|本次复查/.test(parts[0])&&past.test(q)&&!/当前|现在|此刻|今天|目前/.test(q))return false
    }
    const resp=/完整呼吸系统|呼吸系统(?:查体|评估|体检)|全面评估呼吸/;
    if(/血氧|SpO/i.test(label))return /血氧|氧合|SpO|整体呼吸评估/i.test(q);
    if(/生命体征/.test(label))return /生命体征|体温.*脉搏.*呼吸.*血压/.test(q);
    if(/听诊|触诊|叩诊|视诊/.test(label)){
      const method=label.match(/听诊|触诊|叩诊|视诊/)[0];
      if(/肺|呼吸|胸/.test(label))return resp.test(q)||/肺|胸|呼吸音/.test(q)&&(q.includes(method)||/肺部查体|胸部查体|听.*肺|呼吸音/.test(q)&&method==='听诊');
      if(/心/.test(label))return /心脏查体|心血管查体/.test(q)||/心/.test(q)&&(q.includes(method)||method==='听诊'&&/听.*心/.test(q))
    }
    if(/血压|体温|脉搏|呼吸频率/.test(label)&&/生命体征/.test(q))return true;
    if(/肺部|呼吸系统|胸廓|呼吸运动|语颤/.test(label)&&resp.test(q))return true;
    if(/甲状腺|穿刺|颈部|气管位置|喉鸣/.test(label)){
      if(/穿刺处|皮肤/.test(label))return /穿刺处|穿刺.*皮肤|局部皮肤/.test(q);
      if(/穿刺|病理|细胞学/.test(label))return /穿刺|细胞学/.test(q)&&/查阅|调阅|查看|核对|调取|看一下|请提供/.test(q);
      if(/局部检查|触诊|颈部|气管位置|喉鸣/.test(label))return /颈部|甲状腺|喉鸣|气管位置/.test(q)&&/查体|检查|触诊|听|观察/.test(q);
    }
    const groups=[/血压|BP/i,/体温|温度/,/脉搏|脉率/,/呼吸频率|呼吸次数|呼吸速率/,/血气/,/血常规|血细胞分析/,/心电图/,/口腔|颊黏膜/,/腹部|肚子/,/一般观察|一般情况|一般状态/,/吸入操作|吸药操作|吸入方法|使用吸入器/,/医嘱/,/用药|药盒|药物/];
    const match=groups.find(re=>re.test(label));
    if(match)return match.test(q);
    const stem=label.replace(/检查|结果|查体|报告|测量/g,'').trim();
    return stem.length>=2&&q.includes(stem)
  }
  const lines=withoutPracticeHints(raw).replace(/^\uFEFF/,'').split(/\r\n?|\n|\u2028|\u2029/);
  for(let i=0;i<lines.length;i++){
    const line=lines[i].trim(),n=i+1;
    if(!line||/^(?:第\s*\d+\s*轮|[Tt]\s*\d+)\s*[:：]?$/.test(line)||line.replace(time,'')==='')continue;
    if(/[\u0000-\u0008\u000b-\u001f\u007f\ufffd]/.test(line)){issue(n,'含异常字符，请检查 UTF-8 编码');continue}
    let text=line.replace(time,'').replace(round,'').replace(time,'');
    // Some chat exports put the named speaker and the speech on separate
    // lines. Never infer the speaker from parity or absorb a second header.
    const head=text.match(role),speakerTag=head&&(head[1]||head[2]||head[3]).trim().match(who);
    if(speakerTag&&/^[:：]?$/.test(text.slice(head[0].length).replace(time,''))){
      const next=lines[i+1]?.trim()||'';
      if(!speakerTag[1]&&/^【(?:体格检查结果|辅助检查结果|操作资料|资料提示|检查请求)[｜|】]/.test(next))continue;
      if(speakerTag[1]&&next.startsWith('【护理评估结论】'))break;
      if(next&&!next.match(time)&&!/^(?:【[^】]{1,16}】|\[[^\]]{1,16}\]|[A-Za-z\u4e00-\u9fff]{1,12}\s*[:：])/.test(next)&&!mixed.test(next)){
        text=head[0].trimEnd()+'：'+next;i++;
      }
    }
    if(speakerTag){
      const rest=text.slice(head[0].length).replace(time,'');
      if(/^[:：]/.test(rest)){
        const body=rest.slice(1).trim();
        text=speakerTag[0]+'：'+(/^[\[【]/.test(body)?body.replace(time,''):body)
      }
    }
    // Extract only explicit, tagged system observations. Never merge into
    // patient replies, or let a standalone answer key populate the record.
    const result=text.match(/^(?:(?:系统|AISP|患者|病人|AISP患者|AI患者|智能患者|虚拟患者|虚拟病人|家属|模拟患者)\s*[:：]\s*)?【(体格检查结果|辅助检查结果|操作资料|资料提示|检查请求)(?:[｜|]([^】]{1,96}))?】\s*(.*)$/i);
    if(result){
      if(pending.length){lastRequest=pending.join(' ');pending.length=0}
      if(lastRequest&&result[2]&&result[3]&&/^(体格检查结果|辅助检查结果|操作资料)$/.test(result[1])&&
         requested(lastRequest,result[2])&&
         !/未配置|未提供|未设置|暂无结果|结果待|请说明|未测量|没有记录/.test(result[3])){
       const row=result[1]==='辅助检查结果'?48:result[1]==='操作资料'?47:
         /血压|血氧|体温|脉搏|呼吸频率|生命体征|SpO/i.test(result[2])?41:/身高|体重|BMI/i.test(result[2])?42:43;
       objective.push({row,text:'【'+result[2]+'】'+result[3],line:n,request:lastRequest})
      }
      continue
    }
    lastRequest='';
    if(/^(?:(?:学生|护生|护士|考生|我|用户|实习护士|护理实习生|学员|user)\s*[:：]\s*)?【护理评估结论】/i.test(text))break;
    const tag=text.match(role);
    const speaker=tag&&(tag[1]||tag[2]||tag[3]).trim().match(who);
    if(!speaker){issue(n,'未识别说话人或时间标记');continue}
    const rest=text.slice(tag[0].length).replace(time,'');
    if(!/^[:：]/.test(rest)){issue(n,'角色后缺少冒号');continue}
    const body=rest.slice(1).trim();
    if(/[\u0000-\u0008\u000b-\u001f\u007f\ufffd]/.test(body)){issue(n,'含异常字符，请检查 UTF-8 编码');continue}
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
  return {turns,ambiguous,...(objective.length?{objective}:{})};
}
