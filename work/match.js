// 离线病历摘录。所有候选均保留原文，规则只定位已有清单项，不推断诊断或生成答案。
function matchChart(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const found = new Map(), items = new Map(CATALOG.basics.map(item => [item.code,item]));
  const confidential = new Set(['A01.01','A03.04','A03.05','A03.06','A04.05']);
  const uncertain = /不详|未知|不清(?:楚)?|不确定|不明|记不清|说不清|不能确定|无法提供|未(?:提及|提供|询问|问及|详述|记录|明确|核实|查明|查|测|评估|知)|待(?:查|明确|排|核实|确定)|可疑|可能|考虑|疑似|[？?]|或许/;
  const neg = /否认|未见|未诉|没有|从未|从不|不伴|不吸烟|不抽烟|不饮酒|不喝酒|无(?!明显诱因|诱因|法|力|效|创|规律|症状加重)|阴性/;
  const time = /(?:\d+(?:\.\d+)?|[数几半一二两三四五六七八九十多]+)余?(?:个?月|[年天日周]|星期|小时|分钟|时|分|h\b|d\b)|昨日|昨天|今晨|今早|今日|昨晚/i;
  const relatives = /父亲|母亲|父母|兄弟|姐妹|姐姐|哥哥|弟弟|妹妹|兄妹|祖父|祖母|儿子|女儿|子女|其父|其母|双亲/;
  const speaker = /(?:家属|家人|父亲|母亲|父母|家长|儿子|女儿|子女|配偶|妻子|丈夫|爱人|患儿母|患儿父|其母|其父)(?:亲)?(?:补充|代为|称|诉|说|叙述|描述|告知|提供|陈述|反映|代诉|代述|口述|报告)/;
  const resp = /咳嗽|咳痰|咯痰|咳[黄白黏粘脓血]|喘息|喘憋|哮鸣|气促|气短|气喘|喘不上气|呼吸困难|呼吸不畅|胸闷|憋气|干咳|排痰/;
  const symptom = /痛|咳|痰|喘|气促|气短|呼吸困难|发热|发烧|低热|高热|心悸|心慌|胸闷|咯血|呕|恶心|腹泻|腹胀|便血|黑便|尿频|尿急|血尿|头晕|眩晕|晕厥|出血|流血|麻木|无力|乏力|水肿|肿胀|纳差|瘙痒|皮疹|意识障碍|抽搐|耳鸣|视物模糊|停经|宫缩|破水|胎动|黄疸/;
  const illness = /高血压|糖尿病|冠心病|哮喘|慢阻肺|慢性阻塞性肺|心脏病|脑卒中|脑梗|肾病|肿瘤|恶性肿瘤|癌|乙肝|肺结核|心梗|心肌梗死|房颤|心衰|支气管炎|肝炎|肝硬化|胆结石|癫痫|甲亢|甲减|贫血|慢性病/;
  // 相同考点可能含多个不同症状。咳嗽阳性与气促阴性可以并存。
  function sameSign(code,a,b) {
    const re=code==='H01.01'?/咳嗽|干咳|咳痰|咯痰|气促|气短|气喘|呼吸困难|胸闷|喘息|憋气/g:
      code==='C01.02'?new RegExp(illness.source,'g'):null;
    if (!re) return true;
    const first=a.match(re), second=b.match(re);
    return !first || !second || first.some(key=>second.includes(key));
  }
  const activity = /活动|步行|跑步|行走|走路|上楼|下楼|爬楼|劳累|运动|快走/;
  const drug = /青霉素|头孢|阿莫西林|磺胺|阿司匹林|布洛芬|左氧氟沙星|红霉素|链霉素|抗生素|药物|药品|药敏|麻醉药|造影剂/;
  const allergyRx = /疹|瘙痒|红肿|喉头水肿|休克|呼吸困难|气促|起疙瘩|荨麻|发痒|面部水肿|恶心|呕吐/;
  const medicine = /服用|口服|吸入(?:剂|药|沙|噻|布|舒|信|万)|用药|规律服|常服|在服|[长自行曾]期?服|予以|注射胰岛素|使用(?:药|吸入)|氨氯地平|硝苯地平|二甲双胍|胰岛素|沙丁胺醇|噻托溴铵|布地奈德|异丙托溴铵|孟鲁司特|沙美特罗|阿司匹林|氯吡格雷|阿托伐他汀|降压药|降糖药|漏服|停药|未服药/;
  const dose = /\d(?:\.\d+)?\s*(?:[μu㎍m]?g\b|毫克|微克|毫升|ml\b|单位|片|粒|支|喷|揿|吸|袋|克)|半片/i;
  const route = /口服|舌下|静滴|皮下|注射|静脉滴注|吸入|每日|一天|每晚|每晨|按需|每天|每次|次\s*\/\s*(?:日|天|d)|\b(?:bid|qd|tid|qid|q\d+h|prn)\b/i;
  const test = /血常规|血气分析|动脉血气|肺功能|胸片|胸透|心电图|[Cc][Tt](?:示|检查|提示|[：:])|胸部CT|头颅CT|超声|磁共振|MRI|血红蛋白|白细胞|血小板|肌酐|肌钙蛋白|血糖|尿常规|胃镜|肠镜|核磁/;
  const general = {
    'A01.01': /(?:姓名|患者姓名|患儿姓名)\s*[：:为]?\s*[\u3400-\u9fff×*]{2,}/,
    'A01.02': /(?:性别\s*[：:为]?\s*|^|患者|患儿)[男女](?:性|童|$|[，,、\s\d])|(?:男性|女性)患者/,
    'A01.03': /年龄\s*[：:]?\s*\d+|(?:\d+|[一二三四五六七八九十百]+)周?岁|[0-9]+个?月龄|出生日期\s*[：:]\s*\d+/,
    'A01.04': /民族\s*[：:为]?\s*.+|(?:汉|藏|蒙古|满|壮|苗|回|维吾尔|彝|土家|朝鲜|白|傣)族/,
    'A01.05': /出生地\s*[：:为]?\s*.+|出生于.{2,}(?:省|市|县|区|乡|镇|村)/,
    'A02.01': /入院(?:日期|时间)\s*[：:]?\s*\d|(?:日|时|分|点)入院/,
    'A02.02': /(?:入院科室|科别|科室)\s*[：:为]?\s*.+|入住.{1,8}科/,
    'A02.03': /病区\s*[：:]?\s*.+|床号\s*[：:]?\s*.+|[0-9]+床/,
    'A02.04': /(?:急诊|门诊|平车|步行|轮椅|转科|转院).{0,8}入院|入院方式\s*[：:]\s*.+/,
    'A03.01': /职业\s*[：:为]?\s*.+|退休|离休|无业|农民|工人|教师|职员|司机|自由职业|务农/,
    'A03.02': /已婚|未婚|离异|离婚|丧偶|再婚|婚姻(?:状况)?\s*[：:]\s*.+/,
    'A03.03': /(?:文化程度|学历)\s*[：:为]?\s*.+|小学|初中|高中|大专|本科|硕士|博士|中专|文盲/,
    'A03.04': /(?:现住址|住址|居住地址)\s*[：:]\s*.+/,
    'A03.05': /联系人(?:姓名|关系)?\s*[：:]\s*.+/,
    'A03.06': /(?:联系电话|联系方式|手机号码?)\s*[：:]?\s*\d+/,
    'A04.01': /(?:病史|病情)(?:陈述者|叙述者|提供者)\s*[：:]?\s*.+|本人自述|家属代述|本人陈述/,
    'A04.02': /因.{1,15}(?:代诉|代述)/,
    'A04.03': /(?:资料|病史|信息)来源\s*[：:为]?\s*.+|据(?:既往|门诊|住院)病历/,
    'A04.04': /记录(?:时间|日期)\s*[：:]?\s*\d/,
    'A04.05': /记录者\s*[：:]\s*.+/,
    'A04.06': /(?:病史|资料|陈述|叙述|信息|基本|较|尚|欠|不)可靠|来源不一致/
  };
  const history = {
    'C01.01': /(?:平素|既往|以往)(?:身体|体质|健康|体健)|平时体健|一般健康状况/,
    'C01.04': /(?:病情|血压|血糖|症状)?控制(?:可|良|佳|稳定|尚|一般|不|差|欠|情况|平稳|满意)|遗留.{1,12}障碍/,
    'C01.05': /(?:曾|既往|年前|月前).{0,20}住院|住院史/,
    'C02.01': /手术史|曾行.{1,18}术|(?:切除|置换|吻合|修补|介入|搭桥|固定|剖宫产)术|手术[、和及与或]|[、和及与或]手术/,
    'C02.02': /(?:切除|置换|吻合|修补|搭桥|固定|剖宫产)术|曾行.{1,18}术/,
    'C02.03': /外伤史|[曾有无]外伤|外伤[、及和与或]|[、及和与或]外伤|受伤史/,
    'C02.05': /输血/,
    'C03.01': /传染病|肝炎|结核|乙肝|丙肝|梅毒|艾滋病/,
    'C06.01': /疫苗|接种史|预防接种/,
    'C06.02': /(?:流感|乙肝|新冠|肺炎|破伤风|狂犬|麻疹|水痘|百白破|HPV)疫苗|卡介苗/i,
    'D01.01': /吸烟|抽烟|戒烟|烟龄|烟史|烟酒|嗜烟|烟草/,
    'D01.05': /(?:愿意|打算|计划|想|不愿|希望|准备)戒烟|戒烟意愿/,
    'D02.01': /饮酒|喝酒|戒酒|嗜酒|酗酒|烟酒|酒史|白酒|啤酒|红酒/,
    'D03.02': /长期居住|久居|迁居|长期居留/,
    'D03.04': /工作环境|工作条件|工作中接触|职业暴露/,
    'D03.05': /工业毒物|有毒物质|化学毒物|毒物接触|接触毒物/,
    'D03.06': /粉尘|煤尘|矽尘|尘土接触/,
    'D03.07': /放射性物质|放射线接触|辐射接触/,
    'D05.01': /初潮/, 'D05.02': /经期\s*\d|行经\s*\d/,
    'D05.03': /月经(?:周期|规则|规律|不规|紊乱)|周期\s*\d+天/,
    'D05.04': /末次月经|闭经|绝经|LMP\s*[:：]?\s*\d/i,
    'D05.05': /经量|月经量/, 'D05.06': /痛经/,
    'D06.02': /\d+岁结婚|结婚年龄/, 'D06.03': /(?:配偶|丈夫|妻子|爱人)(?:体健|健康|患|身体)/,
    'D06.04': /育有|育[一二三四五\d]|生育[一二三四五\d]|未育|未生育/,
    'D06.05': /孕[一二三四五\d]+产|G\d+\s*P\d+|孕产史|流产|分娩史|剖宫产|顺产/i,
    'D06.06': /(?:孕|妊娠)\s*\d+(?:\+\d+)?周|哺乳期|正在哺乳|目前妊娠|未孕|孕期|现孕|已孕/,
    'D07.01': /药物依赖|物质依赖|吸毒史|滥用药物/
  };
  const daily = {
    'E02.01': /自行管理药物|管理用药|负责用药|负责给药|提醒服药/,
    'E03.01': /想了解|希望了解|想学习|希望学习/,
    'E05.01': /最希望|最想解决|最关心/,
    'F01.01': /三餐|加餐|主食|饮食规律/,
    'F01.02': /低盐|低脂|低糖|流质|普食|软食|糖尿病饮食|禁食|高蛋白饮食/,
    'F01.03': /营养补充|营养粉|蛋白粉/,
    'F02.01': /食欲|胃口|纳差|纳可|纳食|食纳|厌食/,
    'F02.02': /进食量|食量|进食减少|吃得少/,
    'F03.01': /咀嚼困难|咀嚼不便|咬不动/, 'F03.02': /缺牙|义齿|假牙/,
    'F04.01': /吞咽|(?:饮水|喝水|进食).{0,5}呛咳/,
    'F05.01': /恶心|呕吐|反酸|反流|干呕|呕血/,
    'F05.03': /呕吐物|呕吐.{0,6}(?:内容物|咖啡|胆汁|血|ml|毫升)|呕血/i,
    'F06.01': /口干|口腔干燥|口腔疼痛|口腔溃疡|牙痛/,
    'F07.02': /(?:饮水|喝水|饮液).{0,8}(?:ml|毫升|升|杯|瓶)/i,
    'F07.04': /限水|限制饮水|限制液体/,
    'F08.01': /体重.{0,3}\d+(?:\.\d+)?\s*(?:公斤|千克|斤|kg)/i,
    'F08.02': /体重.{0,6}(?:减|增|降|升|变化|稳定)|消瘦/,
    'F09.01': /经口进食|管饲|鼻饲|肠外营养|肠内营养/,
    'G01.01': /(?:平时|平素|既往).{0,6}(?:排便|大便)|排便习惯/,
    'G01.02': /(?:大便|排便|粪便).{0,12}(?:次|正常|形|干|稀|黄|黑|棕|褐|血|水样)|末次排便|黑便|稀便|水样便|柏油样便/,
    'G02.01': /便秘|腹泻|便血|黑便|血便|稀便|水样便|排便困难|排便痛|腹胀|停止排气|肛门排气|柏油样便/,
    'G02.02': /排便费力|大便干|排便困难|排便不尽|\d+天未排便/,
    'G02.03': /腹泻.{0,10}次|水样便|稀便.{0,8}次|鲜血便|黏液脓血便/,
    'G03.01': /大便失禁|便失禁|控制排便/, 'G03.04': /肠造口/,
    'G04.01': /尿频|夜尿|排尿次数|小便.{0,8}次/,
    'G04.02': /尿量|少尿|无尿|多尿|尿少|小便量/,
    'G04.03': /血尿|尿色|尿液|尿黄|脓尿|泡沫尿|肉眼血尿/,
    'G05.01': /尿急|尿痛|排尿困难|尿失禁|漏尿|尿潴留/,
    'H01.01': resp,
    'H01.03': /(?:黄|白|绿|红|血|浓|脓|黏|粘|稠|泡沫|铁锈|少量|大量|粉色|粉红色|多)痰|痰(?:量|色|液|多|少|呈|黄|白|带血|黏|粘|稠|中带|不易|难)|排痰困难|难以咳出|不易咳出/,
    'H01.05': /拍背|排痰机|体位引流|吸痰|祛痰|化痰|雾化吸入/,
    'H02.01': /日常运动|平时运动|经常散步|每天散步|运动习惯/,
    'H02.03': /久坐|长期卧床|平时卧床/, 'H02.04': /活动受限|运动受限|活动耐量/,
    'H03.01': /步行|行走|卧床|坐轮椅|不能下床/, 'H03.02': /床椅转移|翻身|坐起/,
    'H03.03': /(?:行走|走路|步行|平地走).{0,8}(?:米|步|公里)/,
    'H03.04': /上楼|下楼|上下楼|爬楼/,
    'H04.01': /自理|独立行走|独立活动|需人搀扶|需要搀扶|需人协助/,
    'H04.02': /需.{0,6}(?:协助|帮助|搀扶)/, 'H04.03': /拐杖|助行器|轮椅|手杖/,
    'H05.01': /(?:独立|自行|自己)进食|进食.{0,4}协助|需要喂食/,
    'H06.01': /洗澡|沐浴/, 'H06.02': /洗脸|刷牙|梳头|洗漱/,
    'H07.01': /穿衣|穿脱|脱衣/, 'H08.01': /跌倒史|曾跌倒|摔倒|既往跌倒|无跌倒/,
    'H08.02': /头晕|眩晕|站立不稳|步态不稳/, 'H08.03': /(?:害怕|担心|恐惧)跌倒/,
    'I01.01': /(?:睡眠|睡|入睡|起床).{0,5}(?:小时|点|时|h)/i,
    'I01.02': /失眠|多梦|易醒|早醒|夜醒|入睡困难|难以入睡|夜间醒来/,
    'I01.04': /睡眠(?:质量)?(?:差|不好|欠佳|良好|尚可|一般|可|不佳|正常)/,
    'I01.05': /打鼾|打呼噜|憋醒|睡眠呼吸暂停/, 'I02.01': /白天嗜睡|日间嗜睡|白天困倦/,
    'I03.01': /疼痛|[胸头腹胃腰腿肩背颈足膝肢耳眼牙咽胁肋肛]痛|痛感|[刺绞胀钝隐剧灼]痛|痛经|酸痛|疼$/,
    'I04.02': /止痛药|镇痛|止痛治疗/,
    'J01.01': /记忆力|健忘|定向力|认知功能/, 'J02.01': /视力|听力|听不清|视物模糊|耳聋/,
    'J02.03': /眼镜|助听器/, 'J03.01': /麻木|感觉减退|感觉异常/,
    'J04.01': /普通话|方言|翻译/, 'J04.02': /言语不清|言语含糊|表达困难|失语|沟通困难|口齿不清/,
    'K01.01': /焦虑|担忧|恐惧|紧张不安|担心|害怕|烦躁|情绪低落/,
    'K03.01': /工作压力|生活压力|经济压力|心理压力/,
    'L01.01': /独居|同住|共同居住|一人居住|一起生活/,
    'L01.02': /家庭关系|家庭和睦|家人支持/, 'L01.03': /孤独|社会隔离/,
    'L02.01': /照护者|照顾者|照料者|护理者|主要陪护|由.{1,6}(?:照顾|照护|陪护)/,
    'L03.02': /经济困难|经济负担|医疗费用|经济压力/, 'L04.01': /出院后.{0,6}(?:回家|返家|转院|回到|前往)/,
    'M01.01': /避孕需求|避孕措施|避孕方式/
  };
  const observed = {
    'P01.01': /(?:身高|体重)\s*[：:]?\s*\d+(\.\d+)?\s*(?:cm|kg|千克|米|公斤)/i,
    'P01.04': /BMI\s*[：:=]?\s*\d/i,
    'P02.01': /(?:体温|脉搏|心率|心律|HR|\bT|\bP)\s*[：:=]?\s*\d|\d\s*℃/i,
    'P02.02': /(?:呼吸频率|呼吸|血压|BP|\bR|RR)\s*[：:=]?\s*\d|\d+\/\d+\s*mmHg/i,
    'P02.03': /(?:SpO[2₂]|SaO[2₂]|氧饱和度)\s*[：:=为]?\s*\d|\d+\s*%\s*[(（]?(?:吸氧|未吸氧)/i,
    'P03.01': /神志|意识(?:清|模糊|障碍|丧失|不清)|神清|昏迷|昏睡/,
    'P03.03': /瞳孔|对光反射/, 'P04.01': /呼吸(?:急促|浅快|平稳|深快|规则|不规则)|三凹征|桶状胸/,
    'P04.03': /[啰罗]音|呼吸音|叩诊|肺部听诊|哮鸣音/,
    'P05.01': /皮肤(?:完整|干燥|潮湿|苍白|黄染|破损|红肿|弹性|无|有)|皮疹|紫绀|发绀/,
    'P05.02': /黏膜|粘膜/, 'P06.01': /水肿|静脉曲张/,
    'P07.01': /伤口|压疮|压力性损伤|压伤|切口|褥疮/,
    'P07.04': /敷料|换药/, 'P08.01': /留置.{0,4}管|尿管|胃管|引流管|导管|PICC|气管插管/i,
    'P09.01': /吸氧|氧疗|鼻导管给氧|面罩给氧|无创通气|机械通气|肠内营养|肠外营养/,
    'R01.03': /(?:疼痛评分|NRS(?!\s*2002)|VAS)\s*(?:评分)?\s*[：:=为]?\s*\d/i,
    'R02.03': /Barthel.{0,8}\d|巴氏指数.{0,6}\d/i, 'R03.03': /Braden.{0,8}\d/i,
    'R04.04': /Morse.{0,8}\d|跌倒风险.{0,8}(?:分|高危|低危)/i,
    'R05.03': /NRS\s*2002.{0,8}\d/i, 'R06.02': /(?:Caprini|Padua|VTE风险).{0,8}(?:\d|高危|低危)/i
  };
  let section = '', defaultSource = '', lineSource = '', sectionStart = -1;
  const titles = /(?:^|[\r\n。；;，,\s】])[ \t【]{0,10}((?:患者)?一般(?:资料|信息)|基本(?:信息|资料)|主诉|现病史|既往史|既往病史|疾病史|手术史|过敏史|药物过敏史|食物过敏史|用药史|目前用药|个人史|婚育史|月经史|家族史|家族病史|体格检查|查体|辅助检查|实验室检查|专科检查|入院诊断|初步诊断|护理评估|生命体征|治疗经过|医嘱|护理诊断|护理计划|诊断)(?:[ \t]*[：:】]+|(?=[ \t]*(?:\r?\n|$)))/g;
  // Word / 表格常将多项一般资料粘贴在同一行。只在明确的下一字段前分隔，
  // 不拆分病史的自然语言或数值与单位，保留可定位的原文摘录。
  const column = /[ \t\u3000\u00a0]+(?=(?:(?:患者|患儿)?姓名|性别|年龄|出生日期|民族|出生地|入院(?:日期|时间|科室|方式)|病区|床号|职业|婚姻(?:状况)?|文化程度|学历|现住址|住址|居住地址|联系人(?:姓名|关系)?|联系电话|联系方式|手机号码?|身份证(?:号|号码)?|住院号|病历号|病史(?:陈述者|提供者|来源))\s*[：:])/g;
  function process(part) {
    for (const line of part.replace(column,'\n').split(/[。；;\n\r！!]+|(?<=[？?])/)) {
      if (!line.trim()) continue;
      lineSource = '';
      const sentence = line.trim().replace(/^[，,：:]+|[，,]+$/g,'').trim();
      const clauses = [...sentence.matchAll(/[^，,]+/g)];
      for (let index=0; index<clauses.length; index++) {
        const hit=clauses[index], t=hit[0].trim();
        if (!t || /^[-—/.\s]+$/.test(t)) continue;
        const denied=neg.test(t);
        const next = clauses[index+1]?.[0] || '';
        const joinNext = () => sentence.slice(hit.index,clauses[index+1].index+next.length).trim();
        const before = clauses[index-1]?.[0] || '';
        const reporter = speaker.test(t) || /(?:来源|陈述者|提供者).{0,4}(?:家属|父亲|母亲|配偶|妻子|丈夫|女儿|儿子)/.test(t);
        if (reporter) lineSource='family';
        if (/患者(?:本人|自述|称|诉)|本人(?:提供|自述|称|诉|陈述)/.test(t)) lineSource='patient';
        if (/(?:来源|病史陈述者|病史提供者|家属代述[：:]|本人自述[：:])/.test(t)) defaultSource=lineSource;
        const record = /查体|检查|医嘱|体征|诊断/.test(section) || /^(?:病历|记录|检查|查体)(?:记载|显示|提示|见|示|[：:])/.test(t);
        const family = /家族/.test(section) || /家族史|家族病史|家族中|家族遗传|遗传病史/.test(t) ||
          (!reporter && relatives.test(t) && /患|病史|体健|健康|健在|去世|病故|已故|死于|有病|无病|高血压|糖尿病|肿瘤|癌/.test(t) && !/陈述者|同住|照护/.test(t));
        const source = record?'document':lineSource || defaultSource || 'patient';
        function add(code, quote=t, why='', review=false) {
          const meta=items.get(code);
          if (!meta || !quote || quote.length>300) return;
          if (sectionStart>=0 && /^(?:无|有|否认|不详|不清楚|未知|未提及|未问及|未询问|未记录|未核实|未确认|未明确)$/.test(quote)) {
            const full=raw.slice(sectionStart,sectionStart+60);
            const offset=full.indexOf(quote,section.length);
            if (offset>=0 && /^[\s：:】]*$/.test(full.slice(section.length,offset))) quote=full.slice(0,offset+quote.length);
          }
          const missing=uncertain.test(quote) || /[:：]\s*$/.test(quote);
          const privacy=confidential.has(code) || /(?:身份证|手机号码?|联系电话|现住址|姓名)\s*[:：]|1[3-9]\d{9}/.test(quote);
          const no=neg.test(quote), prev=found.get(code);
          const conflict=prev && (prev.conflict ||
            (!prev.missing && !missing && ((prev.no!==no && /^(?:[CD]|G05|H01|F05)/.test(code) && sameSign(code,prev.quote,quote)) ||
            (code==='A01.02' && prev.quote.includes('男')!==quote.includes('男')) ||
            (code==='A01.03' && /\d+岁/.test(prev.quote) && /\d+岁/.test(quote) && prev.quote.match(/\d+岁/)[0]!==quote.match(/\d+岁/)[0]))));
          const score=(missing?0:100)+(review?0:40)+(why?10:0)+Math.min(quote.length,36)+(!no && /^(?:C01\.02|H01\.01)$/.test(code)?50:0);
          if (prev && !conflict && (prev.detail || score<=prev.score) && why!=='痰液特征') return;
          if (prev && prev.detail && prev.quote.length>=quote.length) return;
          const origin=meta.source==='document'||/^[PR]/.test(code)?'document':source;
          const reason=conflict?'前后表述不一致，需复核':privacy?'含身份资料，需脱敏复核':missing?'信息未确定，需复核':review?'内容需复核':(no?'明确否认或阴性 · ':'')+(why||section||'原文关键词');
          found.set(code,{code,quote,source:origin,reason,selected:!(conflict||privacy||missing||review),score,no,missing,conflict,detail:why==='痰液特征'});
        }
        const scan = table => {
          for (const [code,re] of Object.entries(table)) {
            if (!re.test(t)) continue;
            if (code==='A01.03' && /初潮|绝经|结婚|发病|确诊|手术|去世|岁时|岁起|岁开始|岁前|岁后/.test(t)) continue;
            if (code==='I03.01' && denied && !/无疼痛|否认疼痛/.test(t)) continue;
            if (/^P0[12]\.0[12]$/.test(code) && next && re.test(next) && t.length+next.length<290) {
              add(code,joinNext(),'同组测量记录');continue;
            }
            add(code);
          }
        };
        const prefixed = t.match(/^([A-R]\d\d\.\d\d)\s*[:：]\s*.+/);
        if (prefixed) { add(prefixed[1],t,'原清单编码'); continue; }
        if (/诊断|护理计划/.test(section)) continue;
        if (family) {
          if (/父母|父亲|母亲|双亲|其父|其母|^父|^母/.test(t)) add('D04.01',/^(?:父亲|母亲|其父|其母|父|母)/.test(next)?joinNext():t);
          if (/兄弟|姐妹|哥哥|姐姐|子女|儿子|女儿|弟弟|妹妹/.test(t)) add('D04.02');
          if (/类似|同类|相同|同样|家族史|家族病史/.test(t) || /^(?:无|不详|否认)$/.test(t)) add('D04.03',t,'家族病史', !/类似|同类|相同|同样/.test(t));
          if (/遗传/.test(t)) add('D04.04');
          if ((relatives.test(t)||/^[父母兄姐弟妹]/.test(t)) && (illness.test(t)||/患|死于/.test(t))) add('D04.05',t,'亲属疾病');
          continue;
        }
        if (!record) scan(general);
        if (reporter){
          const who=t.match(/^(.+?(?:代述|提供|陈述|补充|称|诉))[：:]/);
          add('A04.01',who?who[1]:t,'家属代述');
          const sex=t.match(/[：:]([男女])(?:性|童)?$/);
          if(sex)add('A01.02',sex[1],'性别');
        }
        if (record) {
          scan(observed);
          if (resp.test(t)) add('P04.02');
          if (test.test(t) || /辅助检查|实验室检查/.test(section)) {
            add('P10.01');
            if (/\d|提示|显示|异常|阴性|阳性|未见|示/.test(t)) add('P10.02');
          }
          if (/(?:伤口|压疮|压力性损伤|切口).{0,18}(?:期|级|cm|厘米)/i.test(t)) add('P07.03');
          if (/(?:管|PICC).{0,12}(?:通畅|固定|堵塞|脱落)/i.test(t)) add('P08.03');
          if (/吸氧|氧疗|给氧|鼻导管/.test(t) && /\d+\s*(?:L|升|%)/i.test(t)) add('P09.02');
          continue;
        }
        const allergy=/过敏/.test(t) || (/过敏/.test(section) && !/吸烟|饮酒|服用|手术|病史|输血|外伤/.test(t)) || (drug.test(t) && allergyRx.test(t));
        if (allergy) {
          const medication=drug.test(t)||/药物/.test(section), food=/食物|食物过敏|海鲜|鱼虾|虾|蟹|鸡蛋|牛奶|花生|芒果/.test(t)||/食物/.test(section);
          const other=/花粉|猫毛|尘螨|粉尘|乳胶|金属|其他过敏/.test(t);
          const q=allergyRx.test(next) && !/否认|无|既往|患者|现有|目前/.test(next) ? joinNext() : t;
          if (medication || (!food&&!other&&(!allergyRx.test(t)||/过敏/.test(t)))) add('C05.01',q,'药物过敏',!medication);
          if (food) add('C05.02',q,'食物过敏');
          if (other) add('C05.03',q,'其他过敏原');
          if (allergyRx.test(q) && !neg.test(t)) {
            add('C05.04',q,'过敏原及反应',!medication&&!food&&!other);
            if (time.test(q)||/休克|重度|严重/.test(q)) add('C05.05',q);
          }
          if (/抗过敏|脱敏|停药后|自行消退/.test(t)) add('C05.06');
          if (!/手术|外伤|传染病|高血压|糖尿病|吸烟|饮酒/.test(t)) continue;
        }
        if (allergyRx.test(t) && /过敏/.test(before)) continue;
        scan(history);
        if (/手术史/.test(section)) add('C02.01');
        if (/既往|疾病史/.test(section) && /^(?:无|不详|否认)$/.test(t)) add('C01.02');
        const past = /既往|疾病史|手术史/.test(section) || /既往|曾患|病史|患有/.test(t);
        if ((past && (illness.test(t)||/有.{1,12}病史|患有|曾患|疾病史/.test(t))) ||
            (illness.test(t) && /史|年|确诊|否认|患/.test(t))) {
          add('C01.02',t,'既往疾病');
          if (time.test(t) && !neg.test(t)) add('C01.03');
        }
        if (time.test(t)) {
          if (/输血/.test(t)) add('C02.06');
          if (/外伤/.test(t)) add('C02.04');
          if (history['C03.01'].test(t)) add('C03.02');
        }
        if (/疫苗|接种/.test(t) && /年|月|日|剂|针/.test(t)) add('C06.03');
        if (history['D01.01'].test(t)) {
          const q=/支|包|根/.test(next)&&!/饮酒|喝酒/.test(next)?joinNext():t;
          const after=q===t?index+1:index+2;
          if (/^(?:已|现已)?戒烟/.test(clauses[after]?.[0]?.trim()||'')) add('D01.01',sentence.slice(hit.index,clauses[after].index+clauses[after][0].length).trim(),'吸烟及戒烟');
          if (/支|包|根|卷烟|电子烟/.test(q)) add('D01.02',q,'烟草用量');
          if (/(?:吸烟|抽烟|烟龄|烟史|吸了).{0,12}年|年.{0,3}(?:烟龄|吸烟史)|包年/.test(q)) add('D01.03',q,'吸烟年限');
          if (/戒烟/.test(t) && time.test(t)) add('D01.04');
        }
        if (history['D02.01'].test(t)) {
          const q=/两|瓶|杯|毫升|ml/i.test(next)&&!/吸烟/.test(next)?joinNext():t;
          if (/两|瓶|杯|毫升|ml|白酒|啤酒|红酒/i.test(q)) add('D02.02',q);
          if (/每|年|偶尔|偶饮|经常/.test(q)) add('D02.03',q);
          if (/戒酒/.test(t)&&time.test(t)) add('D02.04');
        }
        if (!allergy && (medicine.test(t)||/用药/.test(section)||(/吸入/.test(t)&&/治疗|每日|每天/.test(t)))) {
          const q=next && (dose.test(next)||route.test(next))&&!/吸烟|饮酒|进食|排便|运动/.test(next)?joinNext():t;
          add('C04.01',q,'用药记录');
          if (dose.test(q)) add('C04.02',q,'剂量');
          if (route.test(q)) add('C04.03',q,'给药途径或频次');
          if (/末次|最近一次|最后一次/.test(q)) add('C04.04',q);
          if (/自行购|自购|保健品|草药/.test(q)) add('C04.05',q);
          if (/规律|按时|依从|漏服|停药|自行减量/.test(q)) add('C04.06',q);
        }
        if (past || /过敏|婚育|月经|用药/.test(section)) continue;
        scan(daily);
        if (daily['H01.03'].test(t) && !denied) {
          let end=index;
          while (end+1<clauses.length && end-index<5 && /^(?:近.{0,5}痰|痰|呈|为|量|[黏粘]稠|难.{0,2}咳出|不易咳出|[黄白绿]色|色[黄白绿]|[每日]{1,2}.{0,7}(?:ml|毫升))/i.test(clauses[end+1][0].trim())) end++;
          if (end>index) add('H01.03',sentence.slice(hit.index,clauses[end].index+clauses[end][0].length).trim(),'痰液特征');
        }
        scan(observed);
        if (/个人史/.test(section)) continue;
        const chief = section==='主诉' || /^因.{1,60}(?:入院|就诊|来诊)/.test(sentence);
        const current=chief||/现病史|治疗经过/.test(section)||symptom.test(t);
        if (!chief && !section && !denied && symptom.test(t) && time.test(t) && !/过敏|既往/.test(t)) {
          add('B01.01',t,'主诉待确认',true);
          add('B01.02',t,'时长待确认',true);
        }
        if (chief && index===0 && sentence && (symptom.test(sentence)||!/^无$/.test(sentence))) {
          add('B01.01',sentence,'主诉');
          if (time.test(sentence)) add('B01.02',sentence,'主诉时长');
          if ((sentence.match(new RegExp(time.source,'gi'))||[]).length>1) add('B01.03',sentence,'多段时长');
        }
        if (current) {
          if (/发病时间|发病于|起病于|始于|今晨|昨日|昨晚|今早|今天|昨天|(?:天|日|周|月|年|小时|分钟)前/.test(t)) add('B02.01');
          if (/在家|工作时|睡眠中|进食时|运动时|行走时|劳动时/.test(t)) add('B02.02');
          if (/突然|突发|起病急|骤然|急性起病|缓慢起病|起病缓慢|逐渐出现/.test(t)) add('B02.03');
          if (/前驱/.test(t)) add('B02.04');
          if (/诱因|诱发|受凉|着凉|淋雨|劳累后|暴饮暴食后|冷空气|感染后|进食.{0,8}后/.test(t)) add('B02.05');
          if (!denied && /([左右上下前后单双]|心前|脐周|胸骨后|剑突下|心窝|腰背|腹|头|胸|咽|腰|膝).{0,6}(痛|疼|不适|肿胀|麻木)/.test(t)) add('B03.01');
          if (/样痛|绞痛|钝痛|隐痛|刺痛|胀痛|压榨|烧灼|阵发性|持续性|干咳|黄痰|白痰|水样便/.test(t)) add('B03.02');
          if (/轻度|中度|重度|剧烈|剧痛|难忍|明显|[0-9]分/.test(t)&&symptom.test(t)) add('B03.03');
          if (/持续|每次|反复|间歇|阵发|发作.{0,8}次/.test(t)) add('B03.04');
          if (/缓解|好转|减轻/.test(t)&&/后|时|可|无/.test(t)) add('B03.05');
          if (/后加重|时加重|诱发加重|加重因素/.test(t)) add('B03.06');
          if (/逐渐|加重|反复|好转|恶化|进展|减轻|较前/.test(t)) add('B03.07');
          if (/伴有|伴随|伴发|不伴|无伴|伴(?=.{1,10})/.test(t)) add('B04.01');
          if (/随后|继而|之后出现|后出现|同时出现/.test(t)) add('B04.02');
          if (symptom.test(t) && denied) {
            let end=index;
            while (end+1<clauses.length && end-index<4 && neg.test(clauses[end+1][0]) && symptom.test(clauses[end+1][0])) end++;
            add('B04.04',sentence.slice(hit.index,clauses[end].index+clauses[end][0].length).trim(),'相关阴性表现');
          }
          if (/就诊|求诊|就医|未诊治|门诊诊治/.test(t)) add('B06.01');
          if (test.test(t)) add('B06.02');
          if (/治疗|处理|予以|服用|口服|雾化|吸氧|输液|未予诊治/.test(t)) add('B06.03');
          if (/疗效|效果|治疗后|用药后|未见好转|无好转|无效|好转不明显/.test(t)) add('B06.04');
          if (/仍在|正在|继续接受|目前仍/.test(t)&&/治疗|用药|服用|吸氧/.test(t)) add('B06.05');
          if (/精神(?:状态|差|欠佳|可|尚可|不振|萎靡|一般)/.test(t)) add('B07.01');
          if (/失眠|睡眠|入睡/.test(t)) add('B07.02');
          if (/饮食|食欲|纳差|食量|胃口|进食量/.test(t)) add('B07.03');
          if (/大便|二便|排便|腹泻|便秘/.test(t)) add('B07.04');
          if (/小便|二便|排尿|尿量|尿频/.test(t)) add('B07.05');
          if (daily['F08.02'].test(t)) add('B07.06');
          if (/活动受限|不能工作|无法工作|影响.{0,6}(活动|工作|自理)|生活不能自理|活动耐量下降/.test(t)) add('B07.07');
        }
        if (resp.test(t)) {
          const q=/痰|加重|缓解|平卧|气促|气短|喘|呼吸困难|胸闷/.test(next)&&!neg.test(next)?joinNext():t;
          if (time.test(q)||/反复|诱因|受凉|加重|平卧|缓解|后出现|逐渐|夜间|活动后/.test(q)) add('H01.02',q,'呼吸症状经过');
          if (/影响|不能入睡|夜间憋醒|无法入睡|不能平卧|受限|无法活动|无法进食/.test(q)) add('H01.04',q);
        }
        if (activity.test(t)&&/气促|喘|气短|乏力|心悸|胸闷|呼吸困难|疼痛|胸痛/.test(t)) add('H03.05');
        if (!denied && daily['I03.01'].test(t)) {
          if (time.test(t)||/持续|反复|阵发|间歇/.test(t)) add('I03.02');
          if (/痛.{0,6}\d分|[绞胀刺钝隐剧酸]痛|烧灼|压榨|撕裂|放射/.test(t)) add('I03.03');
          if (/缓解|加重|诱发/.test(t)) add('I03.04');
        }
      }
    }
  }
  let pos=0;
  for (const heading of raw.matchAll(titles)) {
    process(raw.slice(pos,heading.index));
    section=heading[1];
    sectionStart=heading.index+heading[0].indexOf(section);
    pos=heading.index+heading[0].length;
  }
  process(raw.slice(pos));
  // 总项前后冲突时，明细也需人工核对。
  for (const [key,related] of Object.entries({
    'C01.02':['C01.03','C01.04'],'C02.01':['C02.02'],'C02.03':['C02.04'],'C02.05':['C02.06'],
    'C05.01':['C05.04','C05.05','C05.06'],'C05.02':['C05.04','C05.05','C05.06'],
    'D01.01':['D01.02','D01.03','D01.04'],'D02.01':['D02.02','D02.03','D02.04'],
    'H01.01':['H01.02','H01.03','H01.04']
  })) if (found.get(key)?.conflict) {
    for (const code of related) {
      const detail=found.get(code);
      if (detail) { detail.selected=false; detail.reason='相关病史有冲突，需复核'; }
    }
  }
  return CATALOG.basics.filter(item=>found.has(item.code)).map(item=>{
    const {code,quote,source,reason,selected}=found.get(item.code);
    return {code,quote,source,reason,selected};
  });
}

// 云端只提议“清单项 ↔ 原文摘录”。写回前再核对证据、主体和限定词。
// 同一项可有多段原文，合为一行，不能让后一条覆盖前一条。
function chartModelMatches(raw,packet){
 const labels={present:'原文明确',denied:'否认或阴性',past:'既往情况',family:'亲属病史',uncertain:'尚不明确'};
 const blocked=new Set(['A01.01','A03.04','A03.05','A03.06','A04.01','A04.05']);
 const list=new Map(),statusOK=s=>typeof s==='string'&&Object.hasOwn(labels,s);
 const natural=number=>Number.isSafeInteger(number)&&number>=0;
 const model=WenjiAI.models.find(m=>m.id===packet?.model);
 if(!model||packet.version!=='wenji-chart-1'||!Array.isArray(packet.items)||packet.items.length>128||
    ![packet.input,packet.output,packet.discarded].every(natural)||!Number.isFinite(packet.cost)||packet.cost<0)
   throw Error('模型返回格式无效，请在模型管理核对本次用量。');
 let discarded=packet.discarded;
 for(const row of packet.items){
  const base=S.basics.get(row?.code),text=row?.quote;
  if(!base||blocked.has(row.code)||!statusOK(row.status)||(row.status==='family'&&!row.code.startsWith('D04.'))||!['patient','family','document'].includes(row.source)||
     typeof text!=='string'||!text.trim()||text.length>480||!raw.includes(text)||text.includes('〔已遮挡〕')){
   discarded++;continue
  }
  const code=row.code,quote=text.trim();
  const group=list.get(code)||{code,quotes:new Set(),origins:new Set(),checks:new Set()};
  group.origins.add(row.source);
  if(row.status!=='present')group.checks.add(labels[row.status]);
  if(row.source==='family')group.checks.add('家属代述');
  if(row.source==='document'&&base.source!=='document')group.checks.add('需核实来源');
  // 宁可请教师确认，也不要将“否认胸痛”中的“胸痛”单独作为当前阳性症状。
  const at=raw.indexOf(quote),after=at+quote.length;
  const prefix=raw.slice(0,at).split(/[。！？;；\n]/).pop();
  const suffix=raw.slice(after).split(/[。！？，,;；\n]/)[0];
  const context=prefix+quote+suffix;
  const flagged=/否认|未见|未诉|没有|从未|不伴|无(?!力|法|创|规律|明显诱因|诱因)|阴性|既往|曾有|家族|父亲|母亲|其父|其母|父母|兄弟|姐妹|配偶|不清|不详|未知|未明确|待查|考虑|可能|疑似|[?？]/;
  if(row.status==='present'&&(flagged.test(context)||/^D04\./.test(code)||code==='B04.04'))group.checks.add('核对原文语境');
  // An excerpt can be literal yet omit a modifier. Keep its complete clause
  // for manual review, never the bare symptom from a negated phrase.
  if(flagged.test(prefix)||/^(?:不详|阴性|待查|可疑|未知|已排除|已否认|不明确|可能|已缓解)/.test(suffix)){
   group.checks.add('核对原文语境');
   if(context.length>480||context.includes('〔已遮挡〕')){discarded++;continue}
   group.quotes.add(context.trim());
  }else group.quotes.add(quote);
  if(raw.indexOf(quote,after)!==-1)group.checks.add('原文多处出现');
  list.set(code,group);
 }
 const matches=[];
 for(const code of S.basics.keys()){
  const group=list.get(code);if(!group)continue;
  const {quotes,origins,checks}=group,pieces=[...quotes].sort((a,b)=>raw.indexOf(a)-raw.indexOf(b));
  if(origins.size>1)checks.add('来源不一致');
  if(pieces.length>1)checks.add('多处摘录');
  const quote=pieces.join('；');
  if(quote.length>2000)checks.add('需精简');
  matches.push({code,quote,pieces,source:origins.size===1?[...origins][0]:'document',
    selected:!checks.size,reason:checks.size?[...checks].join(' · '):'模型匹配原文'});
 }
 return {matches,model:model.label,discarded,cost:packet.cost}
}
