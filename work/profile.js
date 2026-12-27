// Only new plans are seeded. Values live in the same checklist entries as edited
// facts, so reopening a draft, changing tabs or importing a plan never re-rolls it.
const profileFields={
 'A01.01':'姓名','A01.02':'性别','A01.03':'年龄','A01.04':'民族','A01.05':'出生地',
 'A03.01':'职业','A03.02':'婚姻状况','A03.03':'文化程度','A03.04':'现住地','A03.05':'联系人及关系',
 'A04.01':'病史陈述者','A04.02':'代述原因'
};
const profileSurnames='赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏';
const defaultProfile={min:24,max:65,unit:'岁',sex:'不限'};
const profileItems=q=>Studio.bank(q).items.filter(c=>Object.hasOwn(profileFields,c.code));
// Use the actual row IDs (including COPD aliases), not the entire A chapter.
function presetProfileIds(q){
 const d=Studio.definition(q);
 if(!d?.profile||d.config)return [];
 return profileItems(q).filter(c=>c.code!=='A04.02'||d.reporter==='family').map(c=>c.id)
}
const hasProfile=q=>!!(Studio.definition(q)?.profile||(!q.templateKey&&q.entries['A01.05']?.value&&q.entries['A04.01']?.value));
function profileName(q){
 return hasProfile(q)?q.entries[q.kind==='copd'?'name':'A01.01']?.value||'':''
}
function seedProfile(q,d=Studio.definition(q)){
 const range=d?.profile||defaultProfile,choose=list=>list[Math.floor(Math.random()*list.length)];
 const age=range.min+Math.floor(Math.random()*(1+range.max-range.min));
 const years=range.unit==='岁'?age:range.unit==='月'?Math.floor(age/12):Math.floor(age/365);
 const child=years<18,byParent=d?.reporter==='family';
 const sex=range.sex==='不限'?choose(['男','女']):range.sex;
 const cities='北京市 天津市 河北省石家庄市 河北省保定市 山西省太原市 辽宁省沈阳市 吉林省长春市 黑龙江省哈尔滨市 山东省济南市 山东省青岛市 河南省郑州市 陕西省西安市 湖北省武汉市 湖南省长沙市 四川省成都市 重庆市 江苏省南京市 江苏省苏州市 浙江省杭州市 上海市 福建省福州市 广东省广州市 安徽省合肥市 江西省南昌市 云南省昆明市 广西壮族自治区南宁市'.split(' ');
 const home=choose(cities),birth=child||Math.random()<0.62?home:choose(cities);
 function name(s,g,n){
  const names=g==='男'?
    (n<18?'子涵 浩然 一鸣 逸辰 明远 梓轩 乐言 亦凡 嘉树 泽宇':n<50?'明皓 昊宇 晨 俊杰 斌 伟 旭 博文 峰 明宇 洋 凯 立新 远航':'建国 建华 志强 卫东 国强 德明 永平 志刚 建军 国庆 伟 文德'):
    (n<18?'一诺 欣怡 语桐 可欣 梓涵 诗涵 芷晴 雨桐 思妍 若彤':n<50?'佳慧 敏 悦 婷 晓燕 欣 颖 莉 倩 晓彤 雪 丹 静 思远':'秀英 玉兰 桂芳 丽华 淑芬 秀梅 春华 玲 慧娟 玉琴 芳 惠珍');
  return s+choose(names.split(' ').filter(v=>v!==s))
 }
 const surname=choose(profileSurnames),full=name(surname,sex,years);
 const required=d?.kind==='copd'||['产科','生殖医学科'].includes(d?.dept)||['lactational-mastitis','breast-abscess'].includes(d?.id);
 const marriage=child?'不适用':required?'已婚':years<24?'未婚':years<32?choose(['已婚','未婚']):years<65?choose(['已婚','已婚','已婚','离异','未婚']):choose(['已婚','已婚','丧偶']);
 const jobs=[['社区工作人员','大专'],['会计','本科'],['仓库管理员','高中'],['中学教师','本科'],['商店营业员','中专'],['个体经营者','高中'],['制造业工人','中专'],['软件工程师','本科'],['务农','初中'],['图书管理员','大专']];
 const [work,level]=choose(jobs.filter(([,v])=>(years>=23||v!=='本科')&&(d?.kind!=='copd'||v!=='初中')));
 const job=range.job||(child?(years<3?'未入园':years<6?'幼儿园在读':years<12?'小学生':'中学生'):years<20?'在校学生':years>=64&&(work!=='务农'||d?.kind==='copd')?(work==='务农'?'已不再务农':'退休（原'+work+'）'):work);
 const education=child?(years<6?'学龄前':years<12?'小学在读':years<15?'初中在读':'高中在读'):job==='大学生'?'本科在读':job==='在校学生'?'在读':range.job?(['会计','行政文员','出纳员'].includes(job)?choose(['大专','本科']):choose(['高中','中专','大专'])):level;
 const relation=byParent?'母亲':marriage==='已婚'?'配偶':years<45?'母亲':years<60?'姐姐':choose(['儿子','女儿']);
 const cg=relation==='配偶'?(sex==='男'?'女':'男'):relation==='儿子'?'男':'女';
 let relative=name(['姐姐','儿子','女儿'].includes(relation)?surname:choose([...profileSurnames].filter(x=>x!==surname)),cg,relation==='母亲'?years+27:relation==='配偶'?years:relation==='姐姐'?years+3:years-27);
 if(full===relative)relative=surname+(cg==='女'?'淑兰':'明辉');
 const speaker=byParent?relative+'（患儿母亲）':['ischemic-stroke','sepsis-adult'].includes(d?.id)?'本人，家属补充':'本人';
 const info={
  'A01.01':full,'A01.02':sex,'A01.03':age+(range.unit==='月'?'个月':range.unit),
  'A01.04':Math.random()<0.9?'汉族':choose(['回族','满族','壮族','蒙古族','土家族']),
  'A01.05':birth,'A03.01':job,'A03.02':marriage,'A03.03':education,
  'A03.04':home,'A03.05':relative+'（'+relation+'）','A04.01':speaker,
  'A04.02':byParent?'患儿年幼，由母亲代述病史。':''
 };
 const source=byParent?'family':'patient';
 for(const {code,id} of profileItems(q)){
  const value=info[code];if(!value)continue;
  const before=q.entries[id]||{};
  q.entries[id]={exam:false,mode:'direct',source,...before,value,note:profileFields[code]+'：'+value}
 }
 return q
}
function profilePanel(){
 if(!hasProfile(p())||wk().demo)return '';
 const items=profileItems(p()).filter(c=>p().entries[c.id]).map(c=>S.state(p(),c.id));
 const cell=c=>'<button type="button" '+act('edit',c.id)+' title="编辑'+profileFields[c.code]+'"><small>'+profileFields[c.code]+'</small><strong>'+esc(c.value||'待填写')+'</strong></button>';
 const cells=items.map(cell).join('');
 const reroll=wk().sessions.length?'':btn('reroll','重新生成','swap','link');
 return '<section class="panel patient-info"><div class="between wrap profile-head"><h3>'+icon('user')+'患者一般资料 <small>模拟</small></h3><div class="row wrap"><span>点击字段可编辑</span>'+reroll+'</div></div><div class="patient-fields">'+cells+'</div></section>'
}
