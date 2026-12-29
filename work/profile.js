// Only new plans are seeded. Values live in the same checklist entries as edited
// facts, so reopening a draft, changing tabs or importing a plan never re-rolls it.
const profileFields={
 'A01.01':'姓名','A01.02':'性别','A01.03':'年龄','A01.04':'民族','A01.05':'出生地',
 'A02.02':'接诊科室','A02.03':'床号','A02.05':'病案号','A03.01':'职业','A03.02':'婚姻状况','A03.03':'文化程度','A03.04':'现住地','A03.05':'联系人及关系',
 'A04.01':'病史陈述者','A04.02':'代述原因'
};
const profileSurnames='赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏';
const defaultProfile={min:24,max:65,unit:'岁',sex:'不限'};
const profileItems=q=>Studio.bank(q).items.filter(c=>Object.hasOwn(profileFields,c.code));
// Use the actual row IDs (including COPD aliases), not the entire A chapter.
function presetProfileIds(q){
 const d=Studio.definition(q);
 if(!d?.profile)return [];
 return profileItems(q).filter(c=>(c.code!=='A04.02'||d.reporter==='family')&&d.config?.entries?.[c.id]?.exam!==false).map(c=>c.id)
}
// Imported text can also contain a birthplace and a history source. Old generated
// profiles include labelled notes, while early chart imports have only literal values.
function hasProfile(q){
 if(q.templateKey)return !!Studio.definition(q)?.profile;
 if(q.importedChart)return false;
 const birth=q.entries['A01.05'],source=q.entries['A04.01'];
 return !!(birth?.value&&source?.value&&(birth.note||source.note))
}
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
 const job=range.job||(d?.id==='pediatric-gastroenteritis'?'托班幼儿':'')||(child?(years<3?'未入园':years<6?'幼儿园在读':years<12?'小学生':'中学生'):years<20?'在校学生':years>=64&&(work!=='务农'||d?.kind==='copd')?(work==='务农'?'已不再务农':'退休（原'+work+'）'):work);
 const education=child?(years<6?'学龄前':years<12?'小学在读':years<15?'初中在读':'高中在读'):job==='大学生'?'本科在读':job==='在校学生'?'在读':range.job?(['会计','行政文员','出纳员'].includes(job)?choose(['大专','本科']):choose(['高中','中专','大专'])):level;
 const relation=byParent?'母亲':marriage==='已婚'?'配偶':years<45?'母亲':years<60?'姐姐':choose(['儿子','女儿']);
 const cg=relation==='配偶'?(sex==='男'?'女':'男'):relation==='儿子'?'男':'女';
 let relative=name(['姐姐','儿子','女儿'].includes(relation)?surname:choose([...profileSurnames].filter(x=>x!==surname)),cg,relation==='母亲'?years+27:relation==='配偶'?years:relation==='姐姐'?years+3:years-27);
 if(full===relative)relative=surname+(cg==='女'?'淑兰':'明辉');
 const speaker=byParent?relative+'（患儿母亲）':['ischemic-stroke','sepsis-adult'].includes(d?.id)?'本人，家属补充':'本人';
 // Assign a stable teaching record number once. These values are not actual hospital identifiers.
 const token=q.id.replace(/[^a-z0-9]/gi,'').slice(-10).toUpperCase();
 const bed=String(1+([...token].reduce((n,c)=>(n*31+c.charCodeAt(0))%48,0))).padStart(2,'0');
 const setting=presetHx(d)?.time||'';
 const place=/门诊|随访|体检中心|口腔初诊/.test(setting)&&!/入院|住院|病房/.test(setting)?'不适用（门诊）':
   /急诊|分诊/.test(setting)?'急诊评估位 '+bed:/麻醉恢复/.test(setting)?'恢复室 '+bed+'床':'教学病区 '+bed+'床';
 const info={
  'A02.02':d?.dept||q.department||'教学病区','A02.03':q.entries['A02.03']?.value||place,
  'A02.05':q.entries['A02.05']?.value||'WJ-'+token,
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
  const doc=code.startsWith('A02.');
  q.entries[id]={exam:true,mode:doc?'document':'direct',source:doc?'document':source,...before,value,note:profileFields[code]+'：'+value}
 }
 return q
}
function profilePanel(){
 if(wk().demo)return '';
 const q=p(),seeded=hasProfile(q)&&!activeId.startsWith('import-');
 const items=profileItems(q).filter(c=>q.entries[c.id]).map(c=>S.state(q,c.id)).filter(c=>seeded||c.value);
 if(!items.length)return '';
 const label=c=>c.value.replace(/^(?:患者姓名|姓名|性别|年龄)\s*[：:]\s*/,'');
 const cell=c=>'<button type="button" '+act('edit',c.id)+' title="编辑'+profileFields[c.code]+'"><small>'+profileFields[c.code]+'</small><strong>'+esc(label(c)||'待填写')+'</strong></button>';
 // Never seed a profile from an imported chart or fill in missing personal information.
 const reroll=seeded&&!wk().sessions.length?btn('reroll','重新生成','swap','link'):'';
 const identity=items.filter(c=>['A01.01','A01.02','A01.03'].includes(c.code)&&c.value).map(c=>esc(label(c))).join('　')||items.length+' 项';
 // New, blank plans start with the generated profile open for immediate editing.
 const old=$('qProfile'),expanded=old?.dataset.plan===activeId?old.open:activeId.startsWith('new-');
 return '<details class="patient-info q-profile" id="qProfile" data-plan="'+esc(activeId)+'"'+(expanded?' open':'')+'>'+
  '<summary>'+icon('user')+'<span>患者一般资料</span><span class="q-identity">'+identity+'</span><span class="q-profile-more">查看全部</span>'+icon('down')+'</summary>'+
  '<div class="patient-fields">'+items.map(cell).join('')+'</div><div class="row q-profile-note"><span>勾选的姓名、性别、年龄、民族、出生地、科室、床号和病案号由登记资料提供。点击可修改。</span>'+reroll+'</div></details>'
}
