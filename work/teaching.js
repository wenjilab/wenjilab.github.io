// View state is intentionally ephemeral. It never changes the assessment or saved plan.
Object.assign(glyphs,{
 lecture:'<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8m-4-4v4M10 8l5 2.5-5 2.5Z"/>',
 panelToggle:'<rect x="2.5" y="3.5" width="19" height="17" rx="2.5"/><path d="M9 4v16M5.6 8h.5m-.5 4h.5"/>',
 shrink:'<path d="M9 4v5H4m11-5v5h5M9 20v-5H4m11 5v-5h5"/>',
 trail:'<path d="M3 4h5l2 2h11v13H3zM7 13h2l1.6-3 2.7 6 1.8-3H18"/>',
 reduce:'<path d="m3 18 5.5-13L14 18M5 14h7m3-3h6"/>',
 enlargeType:'<path d="m3 18 5.5-13L14 18M5 14h7m3-3h6m-3-3v6"/>'
});
const classroom=(()=>{
 let active=false,collapsed=false,scale=1,hadFull=false;
 const levels=[1,1.13,1.25,1.4];
 const sideButton=()=>'<button class="iconbtn fold-side" '+act('foldSide')+' aria-controls="nav" aria-expanded="'+(!collapsed)+'" title="'+(collapsed?'展开侧栏':'收起侧栏')+'" aria-label="'+(collapsed?'展开侧栏':'收起侧栏')+'">'+icon('panelToggle')+'</button>';
 const buttons=(compact=false)=>'<span class="display-tools">'+
  '<button class="btn enter-lecture" '+act('present')+' aria-label="课堂演示" title="进入课堂演示，收起侧栏并放大内容">'+icon('lecture')+'<span>课堂演示</span></button>'+(compact?'':ib('full','切换全屏','expand'))+'</span>';
 function fontScale(){
  const v=levels[scale];
  document.body.style.setProperty('--read-scale',String(v));
  $('readScale').textContent=Math.round(v*100)+'%';
  $('smallerType').disabled=scale===0;
  $('largerType').disabled=scale===levels.length-1
 }
 function refresh(){
  const strip=$('lectureStrip');
  if(active){
   strip.innerHTML='<span class="lecture-name">'+icon('lecture')+'课堂演示</span>'+
    '<div class="lesson-menu">'+navs.map(([id,n])=>'<button class="btn" '+act('area',id)+' aria-pressed="'+(isAuthoring()===(id==='build'))+'">'+n+'</button>').join('')+'</div>'+
    '<div class="read-size" role="group" aria-label="演示缩放"><button id="smallerType" class="iconbtn" '+act('scale','-1')+' title="缩小内容" aria-label="缩小内容">'+icon('reduce')+'</button><output id="readScale"></output><button id="largerType" class="iconbtn" '+act('scale','1')+' title="放大内容" aria-label="放大内容">'+icon('enlargeType')+'</button></div>'+
    ib('full','切换全屏','expand')+'<button '+act('present')+' class="btn leave" title="退出课堂演示 (Esc)">'+icon('x')+'退出<span>演示</span></button>';
   fontScale()
  }
  if(document.querySelector){
   for(const b of document.querySelectorAll('button[data-a="full"]')){
    b.innerHTML=icon(document.fullscreenElement?'shrink':'expand');
    b.title=document.fullscreenElement?'退出全屏':'全屏显示';
    b.setAttribute('aria-label',b.title)
   }
  }
 }
 function toggle(){
  active=!active;
  if(active){
   hadFull=!!document.fullscreenElement;
   scale=window.innerWidth>1050?1:0
  }
  document.body.classList.toggle('is-presenting',active);
  $('lectureStrip').hidden=!active;
  if(!active){
   $('lectureStrip').textContent='';
   document.body.style.removeProperty('--read-scale');
   if(!hadFull&&document.fullscreenElement)document.exitFullscreen().catch(()=>{})
  }
  refresh();
  const target=active?'#lectureStrip .leave':'#app .enter-lecture';
  document.querySelector(target)?.focus({preventScroll:true})
 }
 function fold(){
  collapsed=!collapsed;
  document.body.classList.toggle('is-folded',collapsed);
  const b=document.querySelector('.fold-side');
  b?.setAttribute('aria-expanded',String(!collapsed));
  if(b){b.title=collapsed?'展开侧栏':'收起侧栏';b.setAttribute('aria-label',b.title)}
 }
 function rescale(n){scale=Math.max(0,Math.min(levels.length-1,scale+n));fontScale()}
 document.addEventListener('fullscreenchange',refresh);
 document.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||$('pop').open)return;
  if(e.key==='Escape'&&active&&!document.fullscreenElement){e.preventDefault();toggle();return}
  if(e.target.matches('input,select,textarea,[contenteditable]'))return;
  if(e.key==='/'&&['home','evalHome'].includes(page)&&$('welcomeSearch')){e.preventDefault();$('welcomeSearch').focus()}
 });
 return {sideButton,buttons,refresh,toggle,fold,rescale}
})();

// Original two-tone teaching illustrations. The paths are decorative.
function lessonArt(rating,i){
 const shapes=[
 '<path fill="#a7cbf2" d="M8 22c0-3 2-5 5-5h14l6 5h22v27H9Z"/><rect x="15" y="11" width="33" height="33" rx="3" fill="#fff" transform="rotate(-7 31 27)"/><path d="M25 17v10m-5-5h10m5-4 7-1m-7 6 7-1"/><path fill="#cce5ff" d="M9 31h50l-5 21H8l-1-18q0-3 2-3Z"/><path d="M22 42h5l3-5 4 9 3-5h6"/>',
 '<rect x="12" y="11" width="39" height="46" rx="5" fill="#b7e7e5"/><rect x="16" y="15" width="31" height="38" rx="2.5" stroke="none" fill="white"/><path d="M25 9h3c1-5 8-5 9 0h3v8H25Z" fill="#d4f4ef"/><path d="m20 26 2 2 4-5m-6 12 2 2 4-5m-6 12 2 2 4-5M31 26h11m-11 9h11m-11 9h6"/><circle cx="48" cy="45" r="10" fill="#c8efe9"/><path d="m44 45 3 3 5-6"/>',
 '<path fill="#dde2ff" d="M12 9h26l11 11v34H12Z"/><path fill="white" d="M38 9v11h11Z"/><path d="M20 20h10m-10 7h18m-18 7h8m-8 7h5"/><path fill="white" d="M35 32h19q4 0 4 4v11q0 4-4 4h-5l-7 6v-6h-7q-4 0-4-4V36q0-4 4-4Z"/><path d="M38 41h.1m6.3 0h.1m6.3 0h.1" stroke-width="3.2"/>',
 '<path d="M9 11h35v27H29l-9 8v-8H9Z" fill="#c5e1ff"/><path d="M17 21h20M17 28h12"/><circle cx="46" cy="44" r="13" fill="white"/><path d="M46 51V37m-5 5 5-5 5 5"/>',
 '<path fill="#c4eeec" d="M10 48h44v6H10zm4-20h7v16h-7zm13 6h7v10h-7zm13-14h7v24h-7z"/><path d="m10 23 11-9 9 6L49 7m-8 0h8v7"/>',
 '<rect x="9" y="10" width="36" height="43" rx="4" fill="#dde2ff"/><path d="M17 20h19m-19 8h10m-10 8h8"/><circle cx="41" cy="38" r="13" fill="white"/><path d="m35 38 4 4 8-9m4 15 8 8"/>'
 ];
 return '<svg aria-hidden="true" viewBox="0 0 66 66" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+shapes[i+(rating?3:0)]+'</svg>'
}
