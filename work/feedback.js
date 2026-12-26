function renderOneFeedback(root,report){
  'use strict';
  const doc=root.ownerDocument||document;
  const labels={ok:'资料充分',partial:'待澄清',miss:'确认漏问',review:'待复核'};
  const keys=Object.keys(labels);
  const rows=report.rows.filter(row=>row&&keys.includes(row.status));
  const totals=items=>keys.map(k=>items.filter(r=>r.status===k).length);
  const groups=new Map();
  for(const r of rows){
    const g=String(r.group||'其他');
    if(!groups.has(g))groups.set(g,[]);
    groups.get(g).push(r);
  }
  function add(parent,tag,cls,text){
    const x=doc.createElement(tag);if(cls)x.className=cls;
    if(text!==undefined)x.textContent=String(text);
    parent.append(x);return x;
  }
  function button(parent,cls,title,click){
    const b=add(parent,'button',cls);b.type='button';b.setAttribute('aria-label',title);b.onclick=click;return b;
  }
  root.replaceChildren();
  const view=add(root,'section','personalScope');
  add(view,'style','',`
.personalScope{--pv-ink:#243c53;--pv-sub:#516981;--pv-line:#dae4ed;--pv-primary:#426b94;--pv-light:#f0f5f9;display:block;color:var(--pv-ink);font:15px/1.6 system-ui,"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",sans-serif;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;text-align:left;letter-spacing:normal;margin:20px 0;container-type:inline-size}
.personalScope *{box-sizing:border-box;min-width:0}
.personalScope .pv-ok{--pv-fg:#345a80;--pv-dot:#426b94;--pv-bg:#e4eef7}
.personalScope .pv-partial{--pv-fg:#82521e;--pv-dot:#bb7b32;--pv-bg:#f9f0e1}
.personalScope .pv-miss{--pv-fg:#973f50;--pv-dot:#ba5366;--pv-bg:#fbe9ee}
.personalScope .pv-review{--pv-fg:#625182;--pv-dot:#816ea7;--pv-bg:#efebf6}
.personalScope h2,.personalScope h3,.personalScope p{margin:0;display:block;color:inherit}
.personalScope h2{font-size:clamp(20px,2vw,25px);line-height:1.45;letter-spacing:-.02em}
.personalScope h3{font-size:17px;line-height:1.5}
.personalScope h3:before{display:inline-block;width:4px;height:16px;background:#426b94;content:"";border-radius:3px;vertical-align:-2px;margin-right:9px}
.personalScope button{display:block;white-space:normal;font:inherit;background:white;text-align:left;color:inherit;cursor:pointer;margin:0;border-radius:10px;box-shadow:none;overflow-wrap:anywhere;transition:background-color .16s,border-color .16s,color .16s,box-shadow .16s,transform .16s}
.personalScope button:focus-visible{outline:3px solid #6b8eaa;outline-offset:2px}
.personalScope button:enabled:active{transform:translateY(1px)}
.personalScope button:disabled{cursor:default}
.personalScope .pv-pad{padding:clamp(15px,2vw,24px);border-radius:16px;background:white;border:1px solid var(--pv-line);box-shadow:0 4px 20px #54789a11}
.personalScope .pv-head{background:radial-gradient(ellipse at top right,#edf4f9,transparent 47%),#fff}
.personalScope .pv-top{display:flex;align-items:center;justify-content:space-between;gap:14px 20px;flex-wrap:wrap;padding-bottom:19px}
.personalScope .pv-top .pv-note{margin-top:5px}
.personalScope .pv-score{display:flex;gap:13px;align-items:center;font-size:14px;color:var(--pv-ink);font-weight:650}
.personalScope .pv-score .pv-ring{width:90px;height:90px;display:grid;place-items:center;border-radius:50%;background:conic-gradient(#426b94 0%,#77adba var(--pc),#e3edf6 var(--pc));padding:8px;box-shadow:inset 0 0 0 1px #54789a11}
.personalScope .pv-ring strong{display:grid;place-items:center;border-radius:50%;background:white;color:#345a80;width:100%;height:100%;font-size:22px;letter-spacing:-.04em;line-height:1}
.personalScope .pv-ring strong.pv-pending{font-size:16px}
.personalScope .pv-score .pv-note{font-weight:500;margin-top:0}
.personalScope .pv-note{color:var(--pv-sub);font-size:13px;line-height:1.65}
.personalScope .pv-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:13px}
.personalScope button.pv-stat{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:5px;border:1px solid var(--pv-line);padding:12px 14px;color:var(--pv-fg);font-size:14px;font-weight:600}
.personalScope .pv-stat strong{font-size:23px;line-height:1.3}
.personalScope .pv-stat:enabled:hover,.personalScope .pv-stat[aria-pressed="true"]{border-color:var(--pv-dot);background:var(--pv-bg);color:var(--pv-fg)}
.personalScope .pv-stat[aria-pressed="true"]{box-shadow:inset 0 0 0 1px var(--pv-dot)}
.personalScope .pv-dot:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--pv-dot);margin-right:8px;box-shadow:0 0 0 3px var(--pv-bg);vertical-align:1px}
.personalScope .pv-fragment{margin:0 0 15px;background:#f9f0e1;padding:9px 12px;color:#82521e;font-size:14px;border-radius:8px}
.personalScope .pv-comment{background:var(--pv-light);border-left:3px solid #6b8eaa;margin-top:15px;padding:11px 15px;border-radius:0 8px 8px 0;font-size:14px}
.personalScope .pv-comment p{white-space:pre-wrap;margin-top:4px}
.personalScope .pv-split{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,6fr);gap:16px;margin-top:16px;align-items:start}
.personalScope .pv-intro{margin:7px 0 12px}
.personalScope .pv-group{width:100%;display:block;padding:11px 10px;border:1px solid transparent}
.personalScope .pv-group:hover,.personalScope .pv-group[aria-pressed="true"]{background:var(--pv-light);border-color:#aeccdf;color:#345a80}
.personalScope .pv-group[aria-pressed="true"]{border-color:var(--pv-primary)}
.personalScope .pv-flex{display:flex;gap:6px 12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
.personalScope .pv-group .pv-flex{font-size:14px;font-weight:600}
.personalScope .pv-bar{display:flex;overflow:hidden;background:#f0f5f9;border-radius:4px;height:9px;margin-top:8px;transform-origin:left}
.personalScope .pv-bar span{height:100%;background:var(--pv-dot);transition:opacity .16s}
.personalScope .pv-bar span+span{border-left:1px solid white}
.personalScope .pv-clear{background:transparent;border:1px solid #aeccdf;border-radius:8px;color:#345a80;font-size:13px;padding:6px 11px}
.personalScope .pv-clear:enabled:hover{background:var(--pv-light);border-color:var(--pv-primary)}
.personalScope .pv-clear:disabled{color:#516981;border-color:var(--pv-line)}
.personalScope .pv-selected{padding:8px 11px;background:var(--pv-light);border-radius:8px;margin:6px 0 8px;color:#345a80;font-size:13px;font-weight:600}
.personalScope .pv-item{padding:14px 0;border-bottom:1px solid var(--pv-line)}
.personalScope .pv-item:last-child{padding-bottom:0;border-bottom:0}
.personalScope .pv-item p{margin-top:6px}
.personalScope .pv-item .pv-flex{flex-wrap:nowrap;align-items:flex-start}
.personalScope .pv-item b{font-size:15px}
.personalScope .pv-tag{flex:none;border-radius:6px;background:var(--pv-bg);color:var(--pv-fg);font-size:13px;font-weight:600;padding:3px 7px}
.personalScope .pv-turns{display:flex;gap:5px;flex-wrap:wrap;align-items:center;margin-top:7px}
.personalScope .pv-turns .pv-note{margin-right:3px}
.personalScope button.pv-turn{display:inline-block;padding:3px 9px;font-size:13px;font-weight:550;border-radius:7px;background:#edf4f9;color:#345a80;border:1px solid transparent}
.personalScope button.pv-context{background:#f8fafc;color:var(--pv-sub);border:1px dashed #aeccdf}
.personalScope button.pv-turn:hover{border-color:#6b8eaa}
.personalScope button.pv-turn[aria-pressed="true"]{color:white;background:var(--pv-primary);border-color:var(--pv-primary)}
.personalScope .pv-list:not(:empty){animation:pvEnter .2s ease-out both}
@keyframes pvEnter{from{opacity:.45;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes pvExtend{from{transform:scaleX(0)}to{transform:scaleX(1)}}
@media(prefers-reduced-motion:no-preference){.personalScope .pv-bar{animation:pvExtend .38s ease-out both}}
@media(prefers-reduced-motion:reduce){.personalScope *{animation:none!important;transition:none!important;transform:none!important}}
@media(max-width:820px){.personalScope .pv-split{grid-template-columns:1fr}}
@container(max-width:765px){.personalScope .pv-split{grid-template-columns:1fr}.personalScope .pv-stats{grid-template-columns:1fr 1fr}}
@media(max-width:660px){.personalScope .pv-stats{grid-template-columns:1fr 1fr;gap:8px}.personalScope button.pv-stat{padding:10px;font-size:13px}.personalScope .pv-stat strong{font-size:19px}.personalScope .pv-top{gap:12px}.personalScope .pv-dot:before{margin-right:6px}.personalScope .pv-score .pv-ring{width:80px;height:80px;padding:7px}.personalScope .pv-ring strong{font-size:20px}.personalScope .pv-turn{min-height:35px}}
@media print{.personalScope .pv-item,.personalScope .pv-group{break-inside:avoid}.personalScope .pv-clear{display:none}.personalScope *{print-color-adjust:exact;animation:none!important;transform:none!important;box-shadow:none!important}}
`);
  const all=totals(rows),pending=rows.length&&all[3]===rows.length;
  const hdr=add(view,'div','pv-pad pv-head'),top=add(hdr,'div','pv-top'),identity=add(top,'div');
  const heading=add(identity,'h2','',report.title);
  add(identity,'p','pv-note',(report.demo?'模拟示例　·　':'')+(report.complete?'完整问诊':'问诊片段')+'　·　共 '+report.turns+' 轮');
  if(!report.complete)add(hdr,'p','pv-fragment','只反馈本片段中可评价的内容。缺少完整记录，无法确认漏问。');
  const score=add(top,'div','pv-score'),ring=add(score,'div','pv-ring');
  const rate=rows.length?100*all[0]/rows.length:0;
  ring.style.setProperty?.('--pc',rate+'%');
  add(ring,'strong',pending?'pv-pending':'',pending?'待复核':rows.length?Math.round(rate)+'%':'—');
  const scoreText=add(score,'div');
  add(scoreText,'div','','资料充分率');
  add(scoreText,'div','pv-note',all[0]+' / '+rows.length+' 项');
  const stats=add(hdr,'div','pv-stats'),filters=[],segments=[];
  let currentGroup='',currentState='',currentTurn=0;
  keys.forEach((k,i)=>{
    const b=button(stats,'pv-stat pv-'+k,labels[k]+' '+all[i]+' 项，筛选明细',()=>{
      currentTurn=0;currentState=currentState===k?'':k;paint();
    });
    add(b,'span','pv-dot',labels[k]);add(b,'strong','',all[i]);
    b.disabled=!all[i];
    filters.push([b,()=>currentState===k]);
  });
  add(hdr,'p','pv-note','资料充分率包含患者主动提供的信息，仅反映资料采集情况。待复核项计入可评价总数，须结合原话核对。');
  const comment=add(hdr,'div','pv-comment');
  add(comment,'b','','评语');
  const message=add(comment,'p');
  function setText(title,value){
    heading.textContent=title;message.textContent=value||'';
    comment.hidden=!String(value||'').trim();
  }
  setText(report.title,report.comment);
  if(!rows.length){add(hdr,'p','pv-note','本次暂无可评价细项。');return setText}
  const split=add(view,'div','pv-split'),chart=add(split,'div','pv-pad'),panel=add(split,'div','pv-pad');
  add(chart,'h3','','各主题的资料充分情况');
  add(chart,'div','pv-note pv-intro','数字为充分项数 / 可评价项数。点选主题和上方状态可组合筛选，再点一次取消。');
  for(const [name,list] of groups){
    const tally=totals(list),info=keys.map((k,i)=>labels[k]+' '+tally[i]+' 项').join('，');
    const b=button(chart,'pv-group',name+'，'+info,()=>{currentTurn=0;currentGroup=currentGroup===name?'':name;paint()});
    b.title=info;filters.push([b,()=>currentGroup===name]);
    const head=add(b,'span','pv-flex');
    add(head,'span','',name);add(head,'span','',tally[0]+' / '+list.length);
    const bar=add(b,'span','pv-bar');bar.setAttribute('aria-hidden','true');
    keys.forEach((k,i)=>{
      if(!tally[i])return;
      const part=add(bar,'span','pv-'+k);
      part.style.width=(100*tally[i]/list.length)+'%';segments.push([part,k]);
    });
  }
  const rowHead=add(panel,'div','pv-flex');add(rowHead,'h3','','逐项回看');
  const clear=button(rowHead,'pv-clear','重置全部筛选',()=>{currentGroup='';currentState='';currentTurn=0;paint()});
  clear.textContent='显示全部';
  add(panel,'div','pv-note pv-intro','点击轮次可查看同一轮涉及的所有考点。请对照原始记录核查，相关轮次只提示上下文。');
  const selected=add(panel,'div','pv-selected');
  selected.setAttribute('aria-live','polite');selected.setAttribute('tabindex','-1');
  const target=add(panel,'div');
  function turns(ids){
    return Array.isArray(ids)?Array.from(new Set(ids.filter(n=>Number.isInteger(n)&&n>0&&n<=report.turns))).sort((a,b)=>a-b):[];
  }
  function turnLinks(item,nums,context){
    if(!nums.length)return;
    const section=add(item,'div','pv-turns'),label=context?'相关轮次':'证据轮次';
    add(section,'span','pv-note',label);
    for(const n of nums){
      const text='第 '+n+' 轮',active=currentTurn===n;
      const b=button(section,'pv-turn'+(context?' pv-context':''),text+(active?'，取消轮次筛选':'，查看同轮关联考点'),()=>{
        currentGroup='';currentState='';currentTurn=active?0:n;
        paint();selected.focus();
      });
      b.textContent=text;b.setAttribute('aria-pressed',String(active));
    }
  }
  function paint(){
    filters.forEach(([b,isOn])=>b.setAttribute('aria-pressed',String(isOn())));
    segments.forEach(([seg,k])=>seg.style.opacity=currentState&&currentState!==k?'.24':'1');
    const items=(currentGroup?groups.get(currentGroup):rows).filter(r=>{
      if(currentTurn)return r.evidence.includes(currentTurn)||r.context.includes(currentTurn);
      return !currentState||r.status===currentState;
    });
    clear.disabled=!currentState&&!currentGroup&&!currentTurn;
    selected.textContent=currentTurn?'第 '+currentTurn+' 轮　·　关联 '+items.length+' 项':[currentGroup||'所有主题',labels[currentState]||'所有状态',items.length+' 项'].join('  /  ');
    target.replaceChildren();
    const list=add(target,'div','pv-list');
    if(!items.length)add(list,'p','pv-note','此筛选条件下没有细项，可点击“显示全部”。');
    for(const r of items){
      const item=add(list,'div','pv-item'),line=add(item,'div','pv-flex');
      const title=add(line,'div');add(title,'div','pv-note',r.group||'其他');add(title,'b','',r.name);
      add(line,'span','pv-tag pv-'+r.status,labels[r.status]);
      const e=turns(r.evidence),c=turns(r.context).filter(n=>!e.includes(n));
      turnLinks(item,e,false);turnLinks(item,c,true);
      if(!e.length&&!c.length)add(item,'p','pv-note','本项未关联问诊轮次。');
    }
  }
  paint();
  return setText;
}

// 只向独立页面传递可公开的核查结果。不要拼接会话、病例、原始话轮或复核备注。
function singleFeedbackData(){
  const record=cur();
  if(!record)return null;
  const {turns,rows}=analysis();
  const seq=arr=>Array.isArray(arr)?[...new Set(arr.filter(t=>Number.isInteger(t)&&t>=1&&t<=turns.length))]:[];
  const complete=record.complete===true;
  const items=eligible(rows).filter(r=>['ok','partial','miss','review'].includes(r.status));
  return {
    title:($('feedbackTitle')?.value||'').trim().slice(0,80)||'护理问诊反馈',
    comment:($('feedbackComment')?.value||'').trim().slice(0,1000),
    complete,turns:turns.length,
    demo:typeof isSample==='function'?!!isSample(record):['A','B','C','D'].includes(record.id),
    rows:items.map(r=>({
      group:typeof r.group==='string'&&r.group.trim()?r.group:'其他',
      name:typeof r.name==='string'&&r.name.trim()?r.name:'问诊细项',
      status:!complete&&r.status==='miss'?'review':r.status,
      evidence:seq(r.evidence),context:seq(r.context)
    }))
  };
}
function feedbackDialog(){
  if(!cur())return inform('请先选择一份已纳入的问诊记录。');
  modal('导出单份反馈网页',
    '<div style="max-width:1100px;margin:auto"><p>只导出当前一份记录的题项名称、判定、关联轮次及下方填写的内容。请核对自定义名称和评语，避免写入个人信息、问诊原话或病例答案。取得文件的人均可查看。</p>'+
    '<label>报告标题（选填）<input type="text" id="feedbackTitle" class="wide" maxlength="80" placeholder="护理问诊反馈" autocomplete="off"></label>'+
    '<label>公开评语（选填）<textarea rows="2" id="feedbackComment" maxlength="1000" autocomplete="off" placeholder="可填写下一次练习的改进建议"></textarea></label>'+
    '<h3>反馈预览</h3><p class="sub">筛选只影响当前查看。导出时保留本次全部可评价条目。</p><div id="feedbackPreview"></div></div>',
    btn('close','取消')+btn('saveFeedback','下载反馈网页','download','primary'),'zoom');
  const report=singleFeedbackData(),target=$('feedbackPreview');
  const updateText=renderOneFeedback(target,report);
  const refresh=()=>{
    report.title=$('feedbackTitle').value.trim()||'护理问诊反馈';
    report.comment=$('feedbackComment').value.trim();
    updateText(report.title,report.comment);
  };
  $('feedbackTitle').oninput=refresh;
  $('feedbackComment').oninput=refresh;
  refresh();
}
function saveFeedback(){
  const report=singleFeedbackData();
  if(!report)return inform('请先选择一份已纳入的问诊记录。');
  const payload=JSON.stringify(report).replace(/[<>&\u2028\u2029]/g,ch=>'\\u'+ch.charCodeAt(0).toString(16).padStart(4,'0'));
  const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'+
    '<meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data:; base-uri \'none\'; form-action \'none\'; connect-src \'none\'">'+
    '<link rel="icon" href="data:,"><title>问迹 · '+esc(report.title)+'</title>'+
    '<style>body{margin:0;color:#243c53;background:#f5f8fb;font-family:system-ui,"Microsoft YaHei",sans-serif}main{width:min(1100px,94%);margin:0 auto}header{padding:16px max(3%,calc(50% - 550px));display:flex;align-items:center;gap:12px;background:linear-gradient(105deg,#eaf2f8 5%,#e0ebf4 85%,#e8eff6);color:#294765;border-bottom:1px solid #cfdeeb;font-size:15px;letter-spacing:.05em}footer{text-align:center;font-size:13px;margin:24px 3%;color:#516981}@media print{body{background:white}main{width:100%}header{padding:0 0 8px;background:none}footer{display:none}}</style></head>'+
    '<body><header><svg aria-hidden="true" width="31" height="31" viewBox="0 0 32 32" fill="none"><rect width="32" height="32" rx="9" fill="#426b94"/><path d="M5 16H11L14 9L18 23L21 16H27" stroke="#fff" stroke-width="2.1" stroke-linejoin="round" stroke-linecap="round"/></svg><b>问迹</b>护理问诊　/　单次练习反馈</header><main id="singleReport"><noscript>请在允许 JavaScript 的浏览器中打开此反馈网页。</noscript></main>'+
    '<footer>本报告仅含本次问诊的评价摘要。请妥善保管，避免公开转发。</footer>'+
    '<scr'+'ipt>('+renderOneFeedback.toString()+')(document.getElementById("singleReport"),'+payload+');</scr'+'ipt></body></html>';
  const saved=download('问迹_护理问诊反馈.html',html,'text/html;charset=utf-8');
  shut();inform('已请求下载单份反馈，请核对文件内容和接收人。');
  return saved;
}
