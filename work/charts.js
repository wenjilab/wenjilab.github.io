const shortNames={sput:'有无咳痰',color:'痰色',texture:'痰液性状',amount:'痰量变化',ease:'排痰难易',exert:'气促情境',limit:'活动受限',smoke:'吸烟状态',packs:'日均烟量',years:'吸烟年限',drug:'吸入药及装置',tech:'操作困难',freq:'用药频次',home:'居家吸氧',hours:'吸氧时长'};
const cut=(x,n=8)=>x.length>n?x.slice(0,n-1)+'…':x;
const textAt=(x,y,s,o={})=>`<text x="${x}" y="${y}" text-anchor="${o.a||'middle'}" font-size="${o.f||14}" font-weight="${o.w||500}" fill="${o.c||'#17355e'}">${esc(s)}</text>`;
const svg=(id,w,h,s,label)=>`<svg xmlns="http://www.w3.org/2000/svg" class="plot" id="${id}" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" font-family="Microsoft YaHei, PingFang SC, Noto Sans CJK SC, sans-serif" role="group" aria-label="${esc(label)}">${s}</svg>`;
const hit=(action,data,text,inset,topic='')=>`<g ${act(action,data)}${topic||action==='group'?' data-topic="'+esc(topic||data)+'"':''} tabindex="0" role="button" aria-label="${esc(text)}"><title>${esc(text)}</title>${inset}</g>`;
function plotHead(name,ic,id,extra=''){
 if(!id)return '<div class="between ph"><h3>'+icon(ic)+name+'</h3></div>';return `<div class="between ph"><h3>${icon(ic)}${name}</h3><div class="row tight">${extra}${ib('svg','下载矢量图','download',id)}${ib('enlarge','放大图表','expand',id)}</div></div>`
}
function baseline(rows){
 if(cur()?.id!=='D'||!included().some(x=>x.id==='B'))return null;
 const b=eligible(analysis(included().find(x=>x.id==='B')).rows);
 if(rows.length!==b.length||rows.some((r,i)=>r.id!==b[i].id))return null;
 const g=grouped(b);return g.length>=3&&g.length<=8?g:null
}
function radar(rows){
 const dimensions=grouped(rows);
 if(!rows.length)return empty('暂无可评价的问诊细项','请检查问卷选择、病例事实或问诊资料。');
 if(dimensions.length<3||dimensions.length>8){
 const h=dimensions.length*35+20;
 return svg('radar',460,h,dimensions.map((z,i)=>{
 const y=24+i*35;
 return hit('group',z.name,z.name,textAt(6,y,cut(z.name,9),{a:'start'})+`<rect x="145" y="${y-12}" width="216" height="12" fill="#e9f0fa" rx="6"/><rect x="145" y="${y-12}" width="${216*z.ok/z.total}" height="12" fill="${colors.ok}" rx="6"/>`+textAt(450,y,z.ok+'/'+z.total+'  '+percent(z.ok,z.total),{a:'end',w:650}))}).join(''),'按主题展示资料充分率')
 }
 const n=dimensions.length,x=240,y=174,R=n===5?119:104,coord=(i,ratio)=>[x+R*ratio*Math.sin(2*i*Math.PI/n),y-R*ratio*Math.cos(2*i*Math.PI/n)],polygon=v=>dimensions.map((g,i)=>coord(i,v(i,g)).map(a=>a.toFixed(1)).join(',')).join(' ');
 let s='';
 for(let k=5;k>0;k--)s+=`<polygon points="${polygon(()=>k/5)}" fill="${k%2?'#f1f6fa':'#fbfdff'}" stroke="#c3d7f3" stroke-linejoin="round"/>`;
 dimensions.forEach((z,i)=>{const [a,b]=coord(i,1);s+=`<path d="M${x} ${y}L${a} ${b}" stroke="#cbdcf6"/>`});
 s+=`<polygon points="${polygon((i,z)=>z.ok/z.total)}" fill="#82aac9" fill-opacity=".20" stroke="#426b94" stroke-linejoin="round" stroke-width="3"/>`;
 const prev=baseline(rows);
 if(prev)s+=`<polygon points="${polygon((i,z)=>prev[i].ok/prev[i].total)}" stroke="#c0761e" stroke-width="2.6" stroke-dasharray="6 5" fill="none"/>`;
 dimensions.forEach((z,i)=>{
 const [a,b]=coord(i,z.ok/z.total),[lx,ly]=coord(i,1),rad=i*2*Math.PI/n;
 const tx=lx+Math.sin(rad)*55,ty=ly-29*Math.cos(rad)-2;
 s+=hit('group',z.name,z.name+' · '+z.ok+'/'+z.total,`<circle cx="${a}" cy="${b}" r="5.2" fill="white" stroke="#426b94" stroke-width="3"/><rect x="${tx-62}" y="${ty-18}" width="124" height="44" fill="#ffffff" fill-opacity="0"/>`+textAt(tx,ty,cut(z.name,7),{f:16,w:600})+textAt(tx,ty+21,percent(z.ok,z.total)+'  ('+z.ok+'/'+z.total+')',{c:'#405f7d',w:650,f:14}));
 });
 return svg('radar',480,335,s,'按各主题纳入的细项数计算资料充分率')
}
let graphTitles={};
const edge=(a,b,c,d,col,width,dashed=false,topic='')=>`<path data-topic="${esc(topic)}" d="M${a} ${b} C${a+(c-a)*.51} ${b}, ${c-(c-a)*.48} ${d}, ${c} ${d}" fill="none" stroke="${col}" stroke-opacity="${width>2 ? .596 : .612}" stroke-width="${width}" ${dashed?'stroke-dasharray="4 5"':''} stroke-linecap="round"/>`;
function network(rows){
 if(!rows.length)return empty('暂无问诊关系','勾选问卷细项并纳入问诊记录后查看。');
 const size=16; graphOffset=Math.min(graphOffset,Math.ceil(rows.length/size)-1);
 let part=grouped(rows.slice(graphOffset*size,(graphOffset+1)*size));
 let sides=[[],[]],used=[0,0];
 for(let g of part){let side=used[0]<=used[1]?0:1;sides[side].push(g);used[side]+=g.total}
 if(part.length===1&&part[0].total>5){const t=part[0],m=Math.ceil(t.total/2);sides=[[{...t,rows:t.rows.slice(0,m)}],[{...t,rows:t.rows.slice(m)}]]}
 const W=708,H=Math.max(352,...sides.map(a=>a.reduce((sum,g)=>sum+Math.max(57,33*g.rows.length+10),0)+12));
 let bg='',nodes='',cx=sides[1].length?354:505,cy=H/2;
 sides.forEach((list,j)=>{
 const dir=j?1:-1,wx=cx+dir*127,ex=cx+dir*222;
 const sizes=list.map(g=>Math.max(57,33*g.rows.length+10)),pad=(H-sizes.reduce((a,b)=>a+b,0))/(list.length+1);let currentY=pad;
 list.forEach((g,l)=>{
 let y=currentY+sizes[l]/2;currentY+=sizes[l]+pad;
 let palette=['#426b94','#4b7388','#6e6993','#435d79','#477688'],cn=palette[part.findIndex(v=>v.name===g.name)%5];
 bg+=edge(cx,cy,wx,y,cn,2.3,false,g.name);
 nodes+=hit('group',g.name,g.name+' · 查看该主题',`<rect x="${wx-47}" y="${y-18}" width="94" height="36" rx="18" fill="white" /><rect x="${wx-47}" y="${y-18}" width="94" height="36" rx="18" stroke="${cn}" stroke-opacity=".565" fill="${cn}" fill-opacity=".094"/>`+textAt(wx,y+5,cut(g.name,6),{f:14.5,w:650,c:cn}));
 g.rows.forEach((r,i)=>{
 let ey=y+(i-(g.rows.length-1)/2)*33,clr=colors[r.status],name=wk().custom[r.id]?.name||shortNames[r.id]||r.name;
 bg+=edge(wx+dir*39,y,ex,ey,clr,1.55,r.status==='review'||r.status==='miss',g.name);
 let rr=`<rect x="${j?ex-9:ex-132}" y="${ey-14}" width="141" height="29" rx="7" fill="#ffffff" fill-opacity="0"/><circle cx="${ex}" cy="${ey}" r="8.2" fill="${tint[r.status]}"/><circle cx="${ex}" cy="${ey}" r="4.8" fill="${clr}"/>`;
 nodes+=hit('detail',r.id,r.name+' · '+states[r.status],rr+textAt(ex+dir*14,ey+5,cut(name,8),{f:14.5,w:500,a:j?'start':'end'}),g.name)
 })
 })
 });
 let core=`<circle cx="${cx}" cy="${cy}" r="51" fill="#dfeaf3"/><circle cx="${cx}" cy="${cy}" r="44" fill="#426b94"/><g transform="translate(${cx-13},${cy-26}) scale(1.08)" stroke="white" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[p().kind==='copd'?'lungs':'speech']}</g>`+textAt(cx,cy+17,'本次问诊',{f:15,c:'#fff',w:600});
 return svg('network',W,H,bg+nodes+hit('transcript','', '查看逐轮问答',core),'本次问诊、主题、考点与原文证据的关系')
}
function timeline(out){
 const groups=grouped(out.rows.filter(r=>r.status!=='document')),n=out.turns.length;
 if(!n||!groups.length)return empty('暂无话轮标注');
 const W=Math.max(875,144+29*n),H=54+groups.length*35,unit=(W-140)/n;
 let lines='',dots='';
 groups.forEach((g,j)=>{
 const y=57+j*35;
 lines+=hit('group',g.name,g.name,textAt(5,y+5,cut(g.name,8),{a:'start',f:14,w:600}));
 let seen=[];
 for(const t of out.turns){
 let x=127+unit*(t.id-.5),focus=g.rows.some(r=>r.evidence.includes(t.id)),ctx=g.rows.some(r=>r.context.includes(t.id));
 if(!focus&&!ctx)continue;
 seen.push(x);dots+=hit('turn',t.id,'第'+t.id+'轮 · '+g.name,`<circle cx="${x}" cy="${y}" r="8.2" fill="${focus?'#507ca5':'#9acbd6'}" stroke="white" stroke-width="1.5"/>`,g.name)
 }
 if(seen.length>1)lines+=`<path data-topic="${esc(g.name)}" d="M${seen[0]} ${y} H${seen.at(-1)}" stroke="#aac2d6" stroke-width="2"/>`;
 });
 let cols=out.turns.map(t=>{let x=127+unit*(t.id-.5);return hit('turn',t.id,'第'+t.id+'轮 '+t.q,`<rect x="${x-unit/2+1.5}" y="5" width="${unit-3}" height="${H-10}" rx="6" fill="${t.id%2?'#f1f6fa':'#f7faff'}"/>`+textAt(x,26,fmt(t.id),{f:13,c:'#516e99'}))}).join('');
 return svg('timeline',W,H,cols+lines+dots,'问诊话轮轨迹，点击轮次查看问答').replace('<svg ','<svg style="--track-w:'+W+'px" ')
}
function saveSvg(id){
 let s=$(id).cloneNode(true),t=({radar:'各主题资料充分率',network:'问诊关系网络图',timeline:'问诊话轮轨迹'})[id];
 let w=Number(s.getAttribute('width')),h=Number(s.getAttribute('height'));
 s.setAttribute('viewBox','0 -68 '+w+' '+(h+118));s.setAttribute('width',w*2);s.setAttribute('height',(h+118)*2);
 s.insertAdjacentHTML('afterbegin',`<rect width="${w}" height="${h+118}" y="-68" fill="#fff"/>`+textAt(14,-38,t,{a:'start',f:20,w:700})+textAt(14,-13,cut(stageLabel(),13)+' · '+cut(sessionText(cur()),20)+' · 教学模拟',{a:'start',c:'#52717a',f:13}));
 s.insertAdjacentHTML('beforeend',textAt(14,h+26,({radar:baseline(eligible(analysis().rows))?'实线为补问后，虚线为原始问诊。仅展示同一病例的脚本差异。':'分母为各主题可评价问诊项数。百分比仅描述资料充分程度。',network:'蓝色为充分，橙色待澄清，紫色待复核，红色为确认漏问。',timeline:'深蓝色为直接证据，浅蓝色为相关上下文。'})[id],{a:'start',f:13,c:'#405d66'}));
 s.removeAttribute('style');s.querySelectorAll('g,[data-topic]').forEach(x=>{for(let a of ['role','tabindex','data-a','data-v','data-topic','class'])x.removeAttribute(a)});
 download(t+'_'+cur().title+'.svg',new XMLSerializer().serializeToString(s),'image/svg+xml;charset=utf-8')
}
function charts(out){
 let rows=eligible(out.rows),numbers=counts(rows),groups=grouped(rows),valid=rows.length>0;
 const pages=Math.ceil(rows.length/16),pending=valid&&numbers.review===rows.length;
 return topicsBar(out)+`<section class="chartgrid">
 <article class="panel graph">${plotHead(groups.length>=3&&groups.length<=8?'问诊主题雷达图':'各主题资料充分率','orbit',valid&&!pending?'radar':'')}
 <div class="chartarea">${pending?empty('逐项复核后可查看图表','全部可评价条目尚待复核。点击考点，关联问答并核对判定。',btn('phase','核对考点','clipboard','soft','detail')):radar(rows)}</div><div class="footgraph"><span class="legend"><i style="background:#507ca5"></i>${baseline(rows)?'补问后':'资料充分率'}</span>${baseline(rows)?'<span class="legend"><b style="width:18px;border-top:2px dashed #c0761e"></b>原始问诊</span>':'<span>充分项数 / 可评价项数</span>'}</div></article>
 <article class="panel graph">${plotHead('问诊关系网络图','graph',valid?'network':'',pages>1?sel('graphPage',Array.from({length:pages},(_,i)=>[i,'第 '+(i+1)+' 组']),graphOffset,'关系图分组'):'')}
 <div class="chartarea network-view">${network(rows)}</div><div class="footgraph">${['ok','partial','review','miss'].filter(k=>numbers[k]).map(k=>key(k)).join('')}<span>点击节点查看原话</span></div></article></section>
 <section class="panel timeline">${plotHead('问诊话轮轨迹','activity',out.turns.length&&out.rows.some(r=>r.status!=='document')?'timeline':'',btn('transcript','全部问答','speech','soft'))}<div class="scroll">${timeline(out)}</div><div class="footgraph">${key('ok','直接证据')}<span class="legend"><i style="background:#9acbd6"></i>相关上下文</span><span>横轴为问答轮次，连线表示同一主题再次出现</span></div>${turnInspector(out)}</section>`
}
