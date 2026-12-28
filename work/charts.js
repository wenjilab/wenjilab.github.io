const shortNames={sput:'有无咳痰',color:'痰色',texture:'痰液性状',amount:'痰量变化',ease:'排痰难易',exert:'气促情境',limit:'活动受限',smoke:'吸烟状态',packs:'日均烟量',years:'吸烟年限',drug:'吸入药及装置',tech:'操作困难',freq:'用药频次',home:'居家吸氧',hours:'吸氧时长'};
const cut=(x,n=8)=>x.length>n?x.slice(0,n-1)+'…':x;
const plotInk={ok:'#15587f',partial:'#a86712',review:'#725693',miss:'#b74b58'};
function plotMark(state,x,y){
 const fill=plotInk[state];
 if(state==='partial')return `<path d="M${x} ${y-7}l7 7-7 7-7-7Z" fill="${fill}"/>`;
 if(state==='review')return `<rect x="${x-5.5}" y="${y-5.5}" width="11" height="11" fill="${fill}" rx="2"/>`;
 if(state==='miss')return `<path d="M${x} ${y-7}l7 13h-14Z" fill="${fill}"/>`;
 return `<circle cx="${x}" cy="${y}" r="5.6" fill="${fill}"/>`
}
const plotKey=k=>`<span class="legend"><svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">${plotMark(k,8,8)}</svg>${states[k]}</span>`;
const textAt=(x,y,s,o={})=>`<text x="${x}" y="${y}" text-anchor="${o.a||'middle'}" font-size="${o.f||14}" font-weight="${o.w||500}" fill="${o.c||'#183454'}">${esc(s)}</text>`;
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
 const h=dimensions.length*42+20;
 return svg('radar',460,h,dimensions.map((z,i)=>{
 const y=29+i*42;
 return hit('group',z.name,z.name,textAt(6,y,cut(z.name,9),{a:'start'})+`<rect x="145" y="${y-12}" width="216" height="12" fill="#e9f0fa" rx="6"/><rect x="145" y="${y-12}" width="${216*z.ok/z.total}" height="12" fill="${plotInk.ok}" rx="6"/>`+textAt(450,y,z.ok+'/'+z.total+'  '+percent(z.ok,z.total),{a:'end',w:650}))}).join(''),'按主题展示资料充分率')
 }
 const n=dimensions.length,x=240,y=181,R=99,coord=(i,ratio)=>[x+R*ratio*Math.sin(2*i*Math.PI/n),y-R*ratio*Math.cos(2*i*Math.PI/n)],polygon=v=>dimensions.map((g,i)=>coord(i,v(i,g)).map(a=>a.toFixed(1)).join(',')).join(' ');
 let s='';
 for(let k=5;k>0;k--)s+=`<polygon points="${polygon(()=>k/5)}" fill="${k%2?'#f2f7fc':'#fcfdff'}" stroke="#c9dcef" stroke-linejoin="round"/>`;
 dimensions.forEach((z,i)=>{const [a,b]=coord(i,1);s+=`<path d="M${x} ${y}L${a} ${b}" stroke="#cddeee"/>`});
 s+=`<polygon points="${polygon((i,z)=>z.ok/z.total)}" fill="#4785d2" fill-opacity=".20" stroke="#15587f" stroke-linejoin="round" stroke-width="3"/>`;
 const prev=baseline(rows);
 if(prev)s+=`<polygon points="${polygon((i,z)=>prev[i].ok/prev[i].total)}" stroke="#c0761e" stroke-width="2.6" stroke-dasharray="6 5" fill="none"/>`;
 dimensions.forEach((z,i)=>{
 const [a,b]=coord(i,z.ok/z.total),[lx,ly]=coord(i,1),rad=i*2*Math.PI/n;
 const vertical=Math.cos(rad);
 const side=Math.abs(vertical)<.4;
 const tx=side?(Math.sin(rad)<0?63:417):lx+Math.sin(rad)*(n>=7?83:72);
 const ty=side?ly-8:ly+(vertical>0?-49:35);
 s+=hit('group',z.name,z.name+' · '+z.ok+'/'+z.total,`<circle cx="${a}" cy="${b}" r="5.2" fill="white" stroke="#15587f" stroke-width="3"/><rect x="${tx-62}" y="${ty-18}" width="124" height="44" fill="#ffffff" fill-opacity="0"/>`+textAt(tx,ty,cut(z.name,7),{f:17,w:650})+textAt(tx,ty+21,percent(z.ok,z.total)+'  ('+z.ok+'/'+z.total+')',{c:'#15587f',w:600,f:16}));
 });
 return svg('radar',480,355,s,'按各主题纳入的细项数计算资料充分率')
}
const compactNetwork=typeof matchMedia==="function"?matchMedia("(max-width:590px)"):null;
const edge=(a,b,c,d,col,width,dashed=false,topic='')=>`<path data-topic="${esc(topic)}" d="M${a} ${b} C${a+(c-a)*.51} ${b}, ${c-(c-a)*.48} ${d}, ${c} ${d}" fill="none" stroke="${col}" stroke-opacity="${width>2 ? .596 : .612}" stroke-width="${width}" ${dashed?'stroke-dasharray="4 5"':''} stroke-linecap="round"/>`;
function network(rows){
 if(!rows.length)return empty('暂无问诊关系','勾选问卷细项并纳入问诊记录后查看。');
 const size=16; graphOffset=Math.min(graphOffset,Math.ceil(rows.length/size)-1);
 let part=grouped(rows.slice(graphOffset*size,(graphOffset+1)*size));
 let sides=[[],[]],used=[0,0];
 for(let g of part){let side=used[0]<=used[1]?0:1;sides[side].push(g);used[side]+=g.total}
 if(part.length===1&&part[0].total>5){const t=part[0],m=Math.ceil(t.total/2);sides=[[{...t,rows:t.rows.slice(0,m)}],[{...t,rows:t.rows.slice(m)}]]}
 const compact=compactNetwork?.matches;
 if(compact)sides=[[],part];
 const W=compact?408:708,H=Math.max(compact?125:344,...sides.map(a=>a.reduce((sum,g)=>sum+Math.max(60,35*g.rows.length+10),0)+12));
 let bg='',nodes='',cx=compact?56:sides[1].length?354:505,cy=H/2;
 sides.forEach((list,j)=>{
 const dir=j?1:-1,wx=compact?167:cx+dir*127,ex=compact?264:cx+dir*222;
 const sizes=list.map(g=>Math.max(60,35*g.rows.length+10)),pad=(H-sizes.reduce((a,b)=>a+b,0))/(list.length+1);let currentY=pad;
 list.forEach((g,l)=>{
 let y=currentY+sizes[l]/2;currentY+=sizes[l]+pad;
 const cn='#769fc7';
 bg+=edge(cx,cy,wx,y,cn,2.3,false,g.name);
 nodes+=hit('group',g.name,g.name+' · 查看该主题的考点',`<rect x="${wx-48}" y="${y-19}" width="96" height="38" rx="10" stroke="#bad4ed" fill="#edf5fd"/>`+textAt(wx,y+5.8,cut(g.name,5),{f:16,w:650,c:'#205996'}));
 g.rows.forEach((r,i)=>{
 let ey=y+(i-(g.rows.length-1)/2)*35,clr=plotInk[r.status],name=wk().custom[r.id]?.name||shortNames[r.id]||r.name;
 bg+=edge(wx+dir*39,y,ex,ey,clr,1.55,r.status==='review'||r.status==='miss',g.name);
 const rr=`<rect x="${j?ex-10:ex-132}" y="${ey-15}" width="142" height="30" rx="7" fill="#ffffff" fill-opacity="0"/><circle cx="${ex}" cy="${ey}" r="8.3" fill="#fff"/>`+plotMark(r.status,ex,ey);
 nodes+=hit('detail',r.id,r.name+' · '+states[r.status],rr+textAt(ex+dir*14,ey+5,cut(name,7),{f:16,w:500,a:j?'start':'end'}),g.name)
 })
 })
 });
 let core=`<circle cx="${cx}" cy="${cy}" r="53" fill="#f0f6fc" stroke="#c5dbf2"/><circle cx="${cx}" cy="${cy}" r="46" fill="#15587f"/><g transform="translate(${cx-13},${cy-26}) scale(1.08)" stroke="white" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${glyphs[p().kind==='copd'?'lungs':'speech']}</g>`+textAt(cx,cy+17,'本次问诊',{f:15,c:'#fff',w:600});
 return svg('network',W,H,bg+nodes+hit('transcript','', '查看逐轮问答',core),'本次问诊、主题、考点与原文证据的关系')
}
function timeline(out){
 const groups=grouped(out.rows.filter(r=>r.status!=='document')),n=out.turns.length;
 if(!n||!groups.length)return empty('暂无话轮标注');
 const W=Math.max(875,144+29*n),H=54+groups.length*35,unit=(W-140)/n;
 let labels=textAt(7,26,'话轮',{a:'start',f:14,c:'#40596c'}),lines='',dots='';
 groups.forEach((g,j)=>{
 const y=57+j*35;
 labels+=hit('group',g.name,g.name,textAt(7,y+5,cut(g.name,8),{a:'start',f:15,w:600}));
 let seen=[];
 for(const t of out.turns){
 let x=127+unit*(t.id-.5),focus=g.rows.some(r=>r.evidence.includes(t.id)),ctx=g.rows.some(r=>r.context.includes(t.id));
 if(!focus&&!ctx)continue;
 seen.push(x);dots+=hit('turn',t.id,'第'+t.id+'轮 · '+g.name+(focus?' · 直接证据':' · 相关上下文'),`<circle cx="${x}" cy="${y}" r="${focus?7.8:6}" fill="${focus?'#15587f':'#fff'}" stroke="${focus?'white':'#168a90'}" stroke-width="${focus?1.5:2.6}"/>`,g.name)
 }
 if(seen.length>1)lines+=`<path data-topic="${esc(g.name)}" d="M${seen[0]} ${y} H${seen.at(-1)}" stroke="#aec7e2" stroke-width="2" pointer-events="none"/>`;
 });
 let cols=out.turns.map(t=>{let x=127+unit*(t.id-.5);return hit('turn',t.id,'第'+t.id+'轮 '+t.q,`<rect x="${x-unit/2+1.5}" y="5" width="${unit-3}" height="${H-10}" rx="6" fill="${t.id%2?'#f2f6fb':'#fafbfd'}"/>`+textAt(x,26,fmt(t.id),{f:14,c:'#40596c'}))}).join('');
 const axis=`<g class="track-labels"><rect width="126" height="${H}" fill="white"/>${labels}</g>`;
 return svg('timeline',W,H,cols+lines+dots+axis,'问诊话轮轨迹，点击轮次查看问答').replace('<svg ','<svg style="--track-w:'+W+'px" ')
}
function saveSvg(id){
 let s=$(id).cloneNode(true),t=({radar:'各主题资料充分率',network:'问诊关系网络图',timeline:'问诊话轮轨迹'})[id];
 let w=Number(s.getAttribute('width')),h=Number(s.getAttribute('height'));
 s.setAttribute('viewBox','0 -68 '+w+' '+(h+118));s.setAttribute('width',w*2);s.setAttribute('height',(h+118)*2);
 s.insertAdjacentHTML('afterbegin',`<rect width="${w}" height="${h+118}" y="-68" fill="#fff"/>`+textAt(14,-38,t,{a:'start',f:20,w:700})+textAt(14,-13,cut(stageLabel(),w<460?10:13)+' · '+cut(sessionText(cur()),w<460?12:20)+' · 教学模拟',{a:'start',c:'#52717a',f:13}));
 s.insertAdjacentHTML('beforeend',textAt(14,h+26,({radar:baseline(eligible(analysis().rows))?'实线为补问后，虚线为原始问诊。仅展示同一病例的脚本差异。':'分母为各主题可评价问诊项数。百分比仅描述资料充分程度。',network:'蓝色为充分，橙色待澄清，紫色待复核，红色为确认漏问。',timeline:'实心圆为直接证据，空心圆为相关上下文。'})[id],{a:'start',f:13,c:'#405d66'}));
 s.removeAttribute('style');s.querySelectorAll('g,[data-topic]').forEach(x=>{for(let a of ['role','tabindex','data-a','data-v','data-topic','class'])x.removeAttribute(a)});
 download(t+'_'+cur().title+'.svg',new XMLSerializer().serializeToString(s),'image/svg+xml;charset=utf-8')
}
function charts(out){
 let rows=eligible(out.rows),numbers=counts(rows),groups=grouped(rows),valid=rows.length>0;
 const pages=Math.ceil(rows.length/16),pending=valid&&numbers.review===rows.length;
 return topicsBar(out)+`<section class="chartgrid">
 <article class="panel graph">${plotHead(groups.length>=3&&groups.length<=8?'问诊主题雷达图':'各主题资料充分率','orbit',valid&&!pending?'radar':'')}
 <div class="chartarea">${pending?empty('请先复核考点','关联原话并确认判定后，这里会显示各主题的资料充分率。',btn('phase','复核考点','clipboard','soft','detail')):radar(rows)}</div><div class="footgraph"><span class="legend"><i style="background:#15587f"></i>${baseline(rows)?'补问后':'资料充分率'}</span>${baseline(rows)?'<span class="legend"><b style="width:18px;border-top:2px dashed #c0761e"></b>原始问诊</span>':'<span>充分项数 / 可评价项数</span>'}</div></article>
 <article class="panel graph">${plotHead('问诊关系网络图','graph',valid?'network':'',pages>1?sel('graphPage',Array.from({length:pages},(_,i)=>[i,'第 '+(i+1)+' 组']),graphOffset,'关系图分组'):'')}
 <div class="chartarea network-view">${network(rows)}</div><div class="footgraph">${['ok','partial','review','miss'].filter(k=>numbers[k]).map(plotKey).join('')}<span>点击考点查看原话</span></div></article></section>
 <section class="panel timeline">${plotHead('问诊话轮轨迹','activity',out.turns.length&&out.rows.some(r=>r.status!=='document')?'timeline':'',btn('transcript','全部问答','speech','soft'))}<div class="scroll">${timeline(out)}</div><div class="footgraph"><span class="legend"><i style="background:#15587f"></i>直接证据</span><span class="legend"><i style="border:2px solid #168a90"></i>相关上下文</span><span>点选轮次查看问答，连线表示同一主题</span></div>${turnInspector(out)}</section>`
}
