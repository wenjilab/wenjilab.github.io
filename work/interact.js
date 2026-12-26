// Theme selection is a display filter only. Charts, rates and exports always use the full review.
let chartTopic='',displayedTurn=0,activeChart=null;
function evidenceTurns(out,topic){
 if(!topic)return out.turns;
 const marked=new Set(out.rows.filter(r=>r.group===topic&&r.status!=='document').flatMap(r=>[...r.evidence,...r.context]));
 return out.turns.filter(t=>marked.has(t.id))
}
function topicsBar(out){
 activeChart=out;
 const names=grouped(out.rows.filter(r=>r.status!=='document')).map(g=>g.name);
 if(!names.includes(chartTopic))chartTopic='';
 const sequence=evidenceTurns(out,chartTopic);
 if(!sequence.some(t=>t.id===displayedTurn))displayedTurn=sequence[0]?.id||0;
 if(!names.length)return '';
 return `<section class="topics" aria-label="图表联动">
 <div class="topic-choices" role="group" aria-label="选择要突出显示的主题">
 ${['',...names].map(n=>`<button class="btn" ${act('topic',n)} aria-pressed="${n===chartTopic}">${n?'':icon('focus')}${esc(n||'全部主题')}</button>`).join('')}
 </div>
 <div id="focus-summary" class="focus-summary">${topicSummary()}</div></section>`
}
function topicSummary(){
 if(!chartTopic)return '<span>选择主题，联动查看图表与原话</span>';
 const rows=eligible(activeChart.rows.filter(r=>r.group===chartTopic));
 const n=evidenceTurns(activeChart,chartTopic).length;
 return `<span>${rows.length?counts(rows).ok+' / '+rows.length+' 项充分':'暂无可评价项'}</span>${n?`<button class="btn link" id="jumpEvidence">${n} 轮原话${icon('down')}</button>`:'<span>暂无关联问答</span>'}${btn('group','考点明细','chevron','link',chartTopic)}`
}
function trackTurnLabel(t){
 return `第 ${t.id} 轮${chartTopic?' · '+chartTopic:''}`
}
function turnInspector(out){
 if(!out.turns.length||!out.rows.some(r=>r.status!=='document'))return '';
 return `<div class="turn-review" id="review-line">${reviewLine(out)}</div>`
}
function reviewLine(out){
 const sequence=evidenceTurns(out,chartTopic);
 if(!sequence.length)return '<div class="between wrap"><span>本主题暂无关联原话，可在考点明细中复核。</span>'+btn('topic','查看全部话轮','swap','link','')+'</div>';
 let index=Math.max(0,sequence.findIndex(t=>t.id===displayedTurn));
 return `<div class="scrub">
 <div class="scrub-title">${icon('speech')}<b id="turn-at">${esc(trackTurnLabel(sequence[index]))}</b></div>
 <div class="scrub-track"><button class="iconbtn" aria-label="上一条问答" ${act('scrub','-1')} ${index===0?'disabled':''}>${icon('chevron')}</button>
 <input type="range" id="turn-slider" min="0" max="${sequence.length-1}" value="${index}" step="1" ${sequence.length===1?'disabled':''} aria-label="浏览相关问答" aria-valuetext="第 ${sequence[index].id} 轮">
 <button class="iconbtn" aria-label="下一条问答" ${act('scrub','1')} ${index>=sequence.length-1?'disabled':''}>${icon('chevron')}</button></div>
 <span id="turn-index">${index+1} / ${sequence.length}</span>
 </div><div id="turn-sample" aria-live="polite">${turnSnippet(out,sequence[index])}</div>`
}
function turnSnippet(out,t){
 const links=out.rows.filter(r=>(!chartTopic||r.group===chartTopic)&&(r.evidence.includes(t.id)||r.context.includes(t.id)));
 return `<div class="turn-line"><b>护生</b><span>${esc(t.q||'（无对应提问）')}</span></div>
 <div class="turn-line"><b>${esc(t.role)}</b><span>${esc(t.a||'（未记录回答）')}</span></div>
 <div class="turn-links">${links.map(r=>`<button class="tag ${r.status}" ${act('detail',r.id)} title="${r.evidence.includes(t.id)?'直接证据':'相关上下文'}">${esc(r.name)} · ${states[r.status]}${icon('chevron')}</button>`).join('')||'<span class="muted">本轮暂无已关联考点</span>'}${btn('turn','查看本轮','speech','link',t.id)}</div>`
}
function moveTurn(index,delta=0){
 if(!activeChart)return;
 const seq=evidenceTurns(activeChart,chartTopic);
 if(!seq.length)return;
 const i=Math.min(seq.length-1,Math.max(0,Number(index)+delta));
 const t=seq[i];if(!t)return;
 displayedTurn=t.id;
 const slider=$('turn-slider');slider.value=String(i);slider.setAttribute('aria-valuetext','第 '+t.id+' 轮');
 $('turn-at').textContent=trackTurnLabel(t);
 $('turn-index').textContent=(i+1)+' / '+seq.length;
 $('turn-sample').innerHTML=turnSnippet(activeChart,t);
 document.querySelectorAll('[data-a="scrub"]').forEach(b=>b.disabled=b.dataset.v==='-1'?i===0:i===seq.length-1);
 markTurn(true);
}
function markTurn(scroll){
 const track=$('timeline');if(!track)return;
 let target;
 track.querySelectorAll('[data-a="turn"]').forEach(n=>{
  let match=+n.dataset.v===displayedTurn;
  n.classList.toggle('at-turn',match);
  if(match&&n.querySelector('rect'))target=n
 });
 if(!scroll||!target)return;
 const holder=track.closest('.scroll');if(!holder)return;
 const a=holder.getBoundingClientRect(),b=target.getBoundingClientRect();
 const axis=track.querySelector('.track-labels')?.getBoundingClientRect().width||0;
 if(b.left<a.left+axis||b.right>a.right)holder.scrollLeft+=b.left-a.left-(a.width+axis)/2+b.width/2;
}
function illuminate(name){
 const app=$('app');
 app.querySelectorAll('.plot [data-topic]').forEach(el=>{
  const match=!!name&&el.dataset.topic===name;
  el.classList.toggle('lowlight',!!name&&!match);
  el.classList.toggle('lit',match);
 })
}
function chooseTopic(name){
 if(!activeChart)return;
 chartTopic=chartTopic===name?'':name;
 displayedTurn=evidenceTurns(activeChart,chartTopic)[0]?.id||0;
 const first=eligible(activeChart.rows).findIndex(r=>r.group===chartTopic);
 const offset=first>=0?Math.floor(first/16):0;
 if(offset!==graphOffset){graphOffset=offset;draw()}
 else{
  document.querySelectorAll('[data-a="topic"]').forEach(e=>e.setAttribute('aria-pressed',String(e.dataset.v===chartTopic)));
  $('focus-summary').innerHTML=topicSummary();
  if($('review-line'))$('review-line').innerHTML=reviewLine(activeChart);
  illuminate(chartTopic)
 }
 markTurn(true)
}
function initChartControls(){
 if(page!=='results'||analysisTab!=='charts'||!activeChart)return;
 const track=$('timeline'),holder=track?.closest?.('.scroll');
 if(holder?.addEventListener){
  holder.addEventListener('scroll',()=>{
   const ratio=track.viewBox.baseVal.width/track.getBoundingClientRect().width;
   if(Number.isFinite(ratio))track.style.setProperty('--track-left',holder.scrollLeft*ratio+'px')
  },{passive:true});
 }
 illuminate(chartTopic);markTurn(false);
}
for(const ev of ['pointerover','focusin','pointerout','focusout']){
 document.addEventListener(ev,e=>{
  if(!activeChart||page!=='results'||analysisTab!=='charts'||$('pop').open||e.pointerType==='touch')return;
  const t=e.target.closest?.('#app .plot g[data-topic],#app .topic-choices button[data-a="topic"]');
  if(!t||(e.relatedTarget?.nodeType&&t.contains(e.relatedTarget)))return;
  illuminate(ev==='pointerover'||ev==='focusin'?t.dataset.topic||t.dataset.v:chartTopic)
 })
}
document.addEventListener('click',e=>{
 if(!e.target.closest?.('#jumpEvidence')||!$('review-line'))return;
 const panel=$('review-line');
 panel.setAttribute('tabindex','-1');panel.focus({preventScroll:true});panel.scrollIntoView({block:'center'});
 markTurn(true)
});
document.addEventListener('input',e=>{if(e.target.id==='turn-slider')moveTurn(e.target.value)});
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented||$('pop').open||e.target.matches('input,select,textarea,[contenteditable]'))return;
 if(e.key==='/'){
   const id=({cases:'caseSearch',form:'formSearch',data:'dataSearch'})[page];
   if(id&&$(id)){e.preventDefault();$(id).focus()}
 }
});

compactNetwork?.addEventListener?.('change',()=>{
 if(!activeChart||page!=='results'||analysisTab!=='charts')return;
 const networkBox=$('network')?.closest('.network-view');
 if(networkBox){
  networkBox.innerHTML=network(eligible(activeChart.rows));
  illuminate(chartTopic)
 }
});
