// A case revision may change patient facts without changing a question.
// Only entries with reviewed fields can use 1.1.0 specialty rules. Never use a
// user-supplied assertion that a rubric is compatible. No answers are stored.
// Each oral specialty field is [question label, stage, expected speaker].
const clinicalScope=new Map([
 ["acne",{"dept":"皮肤科","reporter":"patient"}],
 ["acute-chest-pain",{"dept":"急诊科","reporter":"patient","fields":{"I03.01":["胸痛位置、是否向上肢、下颌或背部放射","症状","patient"],"I03.02":["准确起始时间、持续情况及当前是否仍痛","症状","patient"],"I03.04":["发作时的活动及休息后变化","症状","patient"],"B04.01":["伴随出汗、恶心、气促或晕厥等表现","症状","patient"],"C01.02":["既往冠心病及高血压、糖尿病等危险因素","病史","patient"],"C04.01":["当前心血管用药及症状发生后使用的药物","病史","patient"]}}],
 ["acute-gout",{"dept":"风湿免疫科","reporter":"patient"}],
 ["acute-pancreatitis",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["adhesive-small-bowel-obstruction",{"dept":"胃肠外科","reporter":"patient"}],
 ["adult-obesity",{"dept":"临床营养科","reporter":"patient"}],
 ["adult-umbilical-hernia",{"dept":"普通外科","reporter":"patient"}],
 ["age-related-cataract",{"dept":"眼科","reporter":"patient","fields":{"J02.01":["单眼或双眼视物模糊及原有视力水平","症状","patient"],"B03.07":["视力变化是逐渐进展还是短期突变","症状","patient"],"B03.06":["强光、夜间车灯等加重情境","症状","patient"],"J02.02":["夜间行走、阅读或其他日常活动所受影响","症状","patient"],"J02.03":["平时使用的眼镜以及能否改善视物","病史","patient"],"C02.02":["既往眼部手术及术后视功能变化","病史","patient"],"C05.01":["既往药物过敏反应","病史","patient"]}}],
 ["aki-volume-loss",{"dept":"肾内科","reporter":"patient"}],
 ["alkali-chemical-burn",{"dept":"烧伤整形科","reporter":"patient"}],
 ["allergic-rhinitis",{"dept":"变态反应科","reporter":"patient","fields":{"B03.02":["鼻痒、喷嚏和鼻涕的性状","症状","patient"],"B03.04":["每天发作的时间与频次","症状","patient"],"B02.05":["发作与季节、环境或特定接触的关系","症状","patient"],"B04.01":["眼痒、流泪以及有无咳嗽或喘息","症状","patient"],"B07.02":["鼻塞对夜间睡眠的影响","症状","patient"],"C01.02":["既往哮喘、湿疹或类似鼻炎发作史","病史","patient"],"C04.01":["用过的鼻喷药或抗过敏药物","病史","patient"]}}],
 ["amputation-rehab",{"dept":"康复医学科","reporter":"patient"}],
 ["anal-fissure",{"dept":"结直肠外科","reporter":"patient"}],
 ["anal-fistula",{"dept":"结直肠外科","reporter":"patient"}],
 ["anaphylaxis",{"dept":"急诊科","reporter":"patient"}],
 ["aneurysmal-sah",{"dept":"神经外科","reporter":"patient"}],
 ["ankylosing-spondylitis",{"dept":"风湿免疫科","reporter":"patient"}],
 ["aphthae",{"dept":"口腔科","reporter":"patient"}],
 ["appendicitis",{"dept":"胃肠外科","reporter":"patient","fields":{"B03.07":["腹痛起点、转移顺序和目前位置","症状","patient"],"I03.04":["咳嗽、移动或深呼吸时疼痛是否加重","症状","patient"],"F05.01":["伴随恶心、呕吐及出现时间","症状","patient"],"F02.01":["与平时相比的食欲变化","症状","patient"],"C02.01":["过往腹部手术史","病史","patient"],"B06.03":["此轮腹痛后已用药物或接受的处理","病史","patient"]}}],
 ["ards-recovery",{"dept":"重症医学科","reporter":"patient"}],
 ["ascending-aortic-aneurysm",{"dept":"心脏外科","reporter":"patient"}],
 ["asthma",{"dept":"呼吸与危重症医学科","reporter":"patient"}],
 ["atopic-dermatitis",{"dept":"皮肤科","reporter":"patient","fields":{"B03.01":["瘙痒和皮疹的起始部位及分布","症状","patient"],"B03.07":["反复发作与近期加重的经过","症状","patient"],"I01.02":["瘙痒是否导致难以入睡或夜间醒来","症状","patient"],"C01.02":["既往湿疹、哮喘或过敏性鼻炎","病史","patient"],"D04.05":["一级亲属的哮喘、湿疹或过敏性鼻炎史","病史","patient"],"C04.01":["近期使用的润肤剂、外用药及用途","病史","patient"]}}],
 ["atrial-fibrillation",{"dept":"心血管内科","reporter":"patient"}],
 ["auricular-keloid",{"dept":"烧伤整形科","reporter":"patient"}],
 ["bipolar",{"dept":"精神科","reporter":"patient"}],
 ["bladder-urothelial-cancer",{"dept":"泌尿外科","reporter":"patient"}],
 ["breast-abscess",{"dept":"乳腺外科","reporter":"patient"}],
 ["breast-fibroadenoma",{"dept":"乳腺外科","reporter":"patient","fields":{"B03.01":["自觉肿块的侧别和具体位置","症状","patient"],"B03.07":["何时发现及其后大小、有无变化","症状","patient"],"B04.01":["有无乳房疼痛、乳头溢液或皮肤改变","症状","patient"],"D05.04":["末次月经及肿块变化与月经的关系（适用时）","病史","patient"],"D04.05":["有家族史时的患病亲属、肿瘤种类及年龄","病史","patient"],"C02.02":["既往乳腺手术、活检及相应时间","病史","patient"],"C05.01":["既往药物过敏反应","病史","patient"]}}],
 ["bronchiectasis",{"dept":"呼吸与危重症医学科","reporter":"patient"}],
 ["cap-pneumonia",{"dept":"呼吸与危重症医学科","reporter":"patient"}],
 ["caries",{"dept":"口腔科","reporter":"patient"}],
 ["carpal-tunnel-syndrome",{"dept":"骨科","reporter":"patient"}],
 ["chemotherapy-emesis",{"dept":"肿瘤科","reporter":"patient","fields":{"F05.02":["恶心和呕吐各自起始时间、频次及与化疗的间隔","症状","patient"],"F05.03":["呕吐物特点、估计量及伴随不适","症状","patient"],"F05.04":["能否进食饮水，已采取措施及其效果","症状","patient"],"F07.03":["与平时相比饮水量如何变化","症状","patient"],"B06.03":["本周期化疗的日期及患者所知的方案","病史","patient"],"C04.01":["预防及发作后实际服用的止吐药","病史","patient"],"G01.02":["末次排便及目前排便情况","症状","patient"]}}],
 ["chemotherapy-neuropathy",{"dept":"肿瘤科","reporter":"patient"}],
 ["child-uti",{"dept":"儿科","reporter":"family"}],
 ["cholecystitis",{"dept":"肝胆胰外科","reporter":"patient","fields":{"I03.01":["腹痛部位及有无放射痛","症状","patient"],"I03.02":["腹痛起始时间及是否持续","症状","patient"],"F05.01":["恶心、呕吐或进食后不适","症状","patient"],"B04.01":["有无发热、畏寒等伴随表现","症状","patient"],"C01.02":["既往胆结石或类似发作史","病史","patient"]}}],
 ["chronic-hepatitis-b",{"dept":"肝病科","reporter":"patient"}],
 ["chronic-kidney",{"dept":"肾内科","reporter":"patient","fields":{"B04.03":["踝部肿胀的范围及出现时间","症状","patient"],"G04.03":["尿液外观及泡沫变化","症状","patient"],"G04.02":["尿量变化，区分实测和估计","症状","patient"],"C01.03":["既往肾脏病诊断、随访和持续时间","病史","patient"],"C01.02":["糖尿病或高血压病史","病史","patient"],"C04.05":["近期自行服用的止痛药、草药等","病史","patient"]}}],
 ["chronic-low-back-pain",{"dept":"疼痛科","reporter":"patient","fields":{"I03.01":["腰痛的部位及是否向臀腿放射","症状","patient"],"I03.02":["发作规律及与前期相比的变化","症状","patient"],"I03.04":["哪些姿势、活动或休息会加重或减轻","症状","patient"],"I04.01":["腰痛对睡眠、工作和活动的影响","症状","patient"],"B04.01":["新出现的肢体无力、会阴感觉改变或排尿排便异常","症状","patient"],"C02.03":["近期跌倒、撞击或其他腰部外伤史","病史","patient"],"C01.02":["既往肿瘤、骨质疏松或近期感染等相关病史","病史","patient"]}}],
 ["chronic-myeloid-leukemia",{"dept":"血液内科","reporter":"patient"}],
 ["chronic-spontaneous-urticaria",{"dept":"变态反应科","reporter":"patient"}],
 ["chronic-subdural",{"dept":"神经外科","reporter":"patient"}],
 ["cirrhosis_ascites",{"dept":"肝病科","reporter":"patient","fields":{"G02.01":["腹胀及腹部膨隆出现的时间与进展","症状","patient"],"F02.02":["腹胀对每餐实际进食量的影响","症状","patient"],"G04.02":["尿量是否变化及估计依据","症状","patient"],"B04.01":["近期发热、腹痛等新发不适","症状","patient"],"C01.02":["肝硬化诊断史及既往腹水","病史","patient"],"C04.01":["近期实际用药和利尿剂使用史","病史","patient"]}}],
 ["co-poisoning",{"dept":"急诊科","reporter":"patient"}],
 ["coeliac-disease",{"dept":"临床营养科","reporter":"patient"}],
 ["combined-hepatic-segmentectomy",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["common-bile-duct-stone",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["contact-dermatitis",{"dept":"皮肤科","reporter":"patient"}],
 ["copd",{"dept":"呼吸与危重症医学科","reporter":"patient"}],
 ["dengue-fever",{"dept":"感染科","reporter":"patient"}],
 ["dental-abscess",{"dept":"口腔科","reporter":"patient"}],
 ["depression",{"dept":"精神科","reporter":"patient","fields":{"K01.01":["低落感与对既往喜爱活动的兴趣变化","症状","patient"],"K01.02":["低落持续多久、每周出现几天","症状","patient"],"I01.02":["入睡、夜醒和早醒情况","症状","patient"],"K01.03":["情绪对学习、工作和日常照护的影响","症状","patient"],"K01.04":["直接询问有无自伤或自杀想法、意图及当前安全需要","症状","patient"],"C01.02":["既往抑郁发作和曾否出现情绪高涨、活动异常增多","病史","patient"],"K04.03":["困难时可以联系的家人或其他支持者","病史","patient"]}}],
 ["distal-pancreatectomy",{"dept":"普通外科","reporter":"patient"}],
 ["distal-radius-fracture",{"dept":"骨科","reporter":"patient"}],
 ["dka-recovery",{"dept":"重症医学科","reporter":"patient"}],
 ["dry-eye",{"dept":"眼科","reporter":"patient"}],
 ["ectopic-gestation",{"dept":"妇科","reporter":"patient"}],
 ["epilepsy",{"dept":"神经内科","reporter":"patient"}],
 ["esophageal-carcinoma",{"dept":"胸外科","reporter":"patient"}],
 ["essential-hypertension",{"dept":"心血管内科","reporter":"patient"}],
 ["febrile-neutropenia",{"dept":"肿瘤科","reporter":"patient"}],
 ["fibromyalgia",{"dept":"疼痛科","reporter":"patient"}],
 ["gad",{"dept":"精神科","reporter":"patient"}],
 ["gastric-adenocarcinoma",{"dept":"胃肠外科","reporter":"patient"}],
 ["gastroesophageal-reflux",{"dept":"消化内科","reporter":"patient"}],
 ["geriatric-alzheimer",{"dept":"老年医学科","reporter":"patient"}],
 ["geriatric-osteoporosis",{"dept":"老年医学科","reporter":"patient"}],
 ["geriatric-parkinson",{"dept":"老年医学科","reporter":"patient"}],
 ["gestational-diabetes",{"dept":"产科","reporter":"patient"}],
 ["graves-thyrotoxicosis",{"dept":"甲状腺外科","reporter":"patient"}],
 ["heart-failure",{"dept":"心血管内科","reporter":"patient","fields":{"H01.01":["气促发生在活动时还是休息时","症状","patient"],"H01.02":["平卧是否加重，坐起能否缓解","症状","patient"],"B04.01":["脚踝或小腿肿胀的主观变化","症状","patient"],"B07.06":["近几日体重变化和称量时间","症状","patient"],"C01.03":["既往心衰病程、住院和治疗经过","病史","patient"],"C04.01":["目前心脏病用药、利尿剂名称及用途","病史","patient"]}}],
 ["heat-exhaustion",{"dept":"急诊科","reporter":"patient"}],
 ["heavy-menstrual-bleeding",{"dept":"妇科","reporter":"patient","fields":{"D05.05":["经量较平时的变化及卫生用品更换情况","症状","patient"],"D05.02":["每次行经天数及较以往的变化","病史","patient"],"D05.03":["月经周期间隔及是否规律","病史","patient"],"D05.04":["末次月经首日","病史","patient"],"B04.01":["经间期出血、盆腔疼痛或压迫感","症状","patient"],"B07.07":["出血对工作、外出及生活的影响","症状","patient"],"C04.01":["近期使用的激素类或抗凝药及用途","病史","patient"]}}],
 ["hemorrhoids",{"dept":"结直肠外科","reporter":"patient","fields":{"G02.03":["便血次数、肉眼量、颜色及与排便的关系","症状","patient"],"B04.03":["排便时肿物脱出、能否自行回纳","症状","patient"],"I03.01":["排便时有无肛门疼痛及其部位","症状","patient"],"G02.02":["近期便质、排便费力及久蹲","症状","patient"],"G01.01":["平时排便习惯与频次","病史","patient"],"C04.01":["抗凝、抗血小板药和其他相关用药","病史","patient"],"C05.01":["既往药物过敏反应","病史","patient"]}}],
 ["herpes-zoster",{"dept":"感染科","reporter":"patient"}],
 ["hip-fracture",{"dept":"骨科","reporter":"patient","fields":{"B02.02":["跌倒时的环境与着地经过","病史","patient"],"I03.01":["髋部或腹股沟痛的侧别与部位","症状","patient"],"I03.03":["静息与移动时疼痛的差别","症状","patient"],"H03.01":["受伤后站立、负重情况与原来相比如何","症状","patient"],"H02.04":["受伤前的步行能力和原有限制","病史","patient"],"I04.02":["受伤后已做的止痛处理及时间","病史","patient"]}}],
 ["hip-replacement-rehab",{"dept":"康复医学科","reporter":"patient"}],
 ["hyperemesis-gravidarum",{"dept":"产科","reporter":"patient"}],
 ["iga-nephropathy",{"dept":"肾内科","reporter":"patient"}],
 ["immune-thrombocytopenia",{"dept":"血液内科","reporter":"patient"}],
 ["infant-bronchiolitis",{"dept":"儿科","reporter":"family"}],
 ["infertility",{"dept":"生殖医学科","reporter":"patient","fields":{"D06.07":["备孕起点、未避孕同房的持续时间及频率","病史","patient"],"D05.03":["月经周期间隔及规律性","病史","patient"],"D05.06":["有无痛经及其对日常活动的影响","症状","patient"],"M02.02":["经本人同意询问同房痛或其他功能困难","症状","patient"],"D06.05":["既往妊娠、分娩、流产与异位妊娠经历","病史","patient"],"C02.02":["盆腔或输卵管手术的时间、部位及经过","病史","patient"],"D06.03":["伴侣已知生殖健康问题和既往评估","病史","patient"]}}],
 ["influenza",{"dept":"感染科","reporter":"patient","fields":{"B02.03":["起病缓急及最早出现的表现","症状","patient"],"H01.01":["咳嗽性质及是否出现呼吸困难","症状","patient"],"B04.01":["咽痛、头痛、肌肉酸痛与乏力","症状","patient"],"B02.05":["发病前有无流感样症状者接触史","病史","patient"],"C01.02":["可能影响重症风险的基础疾病","病史","patient"],"C06.02":["本流行季流感疫苗接种情况","病史","patient"]}}],
 ["infrarenal-aortic-aneurysm",{"dept":"血管外科","reporter":"patient"}],
 ["inguinal_hernia",{"dept":"普通外科","reporter":"patient","fields":{"B03.01":["鼓包的位置和侧别","症状","patient"],"B03.06":["久站、咳嗽或用力时肿块的变化","症状","patient"],"B03.05":["平卧休息后肿块是否自行缩小","症状","patient"],"I03.02":["疼痛有无突然出现、加重或转为持续","症状","patient"],"B04.01":["新发呕吐、腹胀或停止排气排便","症状","patient"],"C02.02":["既往腹股沟疝修补等手术的部位与时间","病史","patient"],"C05.01":["既往药物过敏反应","病史","patient"]}}],
 ["intracranial-meningioma",{"dept":"神经外科","reporter":"patient"}],
 ["intrahepatic-cholangiocarcinoma",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["invasive-breast-cancer",{"dept":"乳腺外科","reporter":"patient"}],
 ["iron-deficiency",{"dept":"血液内科","reporter":"patient","fields":{"B03.07":["乏力的起始及变化经过","症状","patient"],"H03.05":["活动后气短、心悸及对活动的影响","症状","patient"],"G02.01":["有无便血、黑便等失血线索","症状","patient"],"D05.05":["有月经史时，了解经量和近期变化","病史","patient"],"F01.01":["日常膳食和主要食物种类","病史","patient"],"C04.01":["近期或长期服用的药物，包括止痛药和铁剂","病史","patient"]}}],
 ["ischemic-stroke",{"dept":"神经内科","reporter":"patient","fields":{"B02.01":["分别记录最后正常时间与首次发现异常时间","病史","family"],"B02.03":["神经症状的起病方式、是否突发","症状","patient"],"B03.01":["受累肢体的侧别及部位","症状","patient"],"J04.02":["有无言语含糊、理解或表达困难","症状","patient"],"C04.04":["若服用抗凝药，末次用药时间","病史","patient"],"C04.01":["核实近期是否使用抗凝药及药名","病史","patient"]}}],
 ["knee-osteoarthritis",{"dept":"骨科","reporter":"patient"}],
 ["lactational-mastitis",{"dept":"乳腺外科","reporter":"patient"}],
 ["laparoscopic-cholecystectomy",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["late-onset-neonatal-infection",{"dept":"新生儿科","reporter":"family"}],
 ["lead-exposure",{"dept":"职业病科","reporter":"patient"}],
 ["lgib",{"dept":"消化内科","reporter":"patient","fields":{"G01.02":["血色、与粪便是否混合及最后一次血便时间","症状","patient"],"G02.03":["便血次数、出血量线索及是否持续","症状","patient"],"G01.04":["便血前后有无腹痛或腹泻","症状","patient"],"H08.02":["起身时有无头晕、站立不稳","症状","patient"],"C04.01":["抗凝、抗血小板药及非甾体抗炎药使用史","病史","patient"],"C01.05":["既往因消化道出血住院的经历","病史","patient"]}}],
 ["low-voltage-electrical-injury",{"dept":"烧伤整形科","reporter":"patient"}],
 ["lower-extremity-pad",{"dept":"血管外科","reporter":"patient"}],
 ["lower-limb-dvt",{"dept":"血管外科","reporter":"patient","fields":{"B03.01":["小腿肿痛起于哪一侧及累及范围","症状","patient"],"I03.02":["小腿胀痛起始、持续及变化","症状","patient"],"B04.01":["是否同时出现胸痛、新发气短或咯血","症状","patient"],"C02.02":["近期手术名称与时间","病史","patient"],"H02.03":["近期卧床、固定或明显减少活动的情况","病史","patient"],"C01.02":["既往深静脉血栓、肺栓塞或活动性肿瘤史","病史","patient"]}}],
 ["lower-limb-varicosities",{"dept":"血管外科","reporter":"patient"}],
 ["lung-adenocarcinoma",{"dept":"胸外科","reporter":"patient"}],
 ["masld",{"dept":"肝病科","reporter":"patient"}],
 ["migraine",{"dept":"神经内科","reporter":"patient"}],
 ["mild-head-injury",{"dept":"神经外科","reporter":"patient","fields":{"B02.02":["头部受伤的经过、时间与撞击方式","病史","patient"],"I03.02":["头痛从何时开始、有无加重","症状","patient"],"F05.01":["恶心、呕吐及伤后出现情况","症状","patient"],"B04.03":["短暂意识丧失或伤前、伤后记忆空白","症状","patient"],"A04.03":["有无目击者可补充意识变化经过","病史","patient"],"C04.01":["正在使用的抗凝或抗血小板药物","病史","patient"]}}],
 ["mitral-regurgitation",{"dept":"心脏外科","reporter":"patient"}],
 ["multiple-myeloma",{"dept":"血液内科","reporter":"patient"}],
 ["multivessel-cad",{"dept":"心脏外科","reporter":"patient"}],
 ["neonatal-jaundice",{"dept":"新生儿科","reporter":"family","fields":{"B02.01":["首次发现黄染的时间及当时出生时龄","症状","family"],"B03.07":["黄染最初部位、范围及变化","症状","family"],"F02.02":["吃奶次数、有效吃奶及与平时的比较","病史","family"],"D04.02":["同胞中有无新生儿期因黄疸接受光疗者","病史","family"],"G01.02":["大便颜色及最近一次排便情况","症状","family"],"G04.03":["尿色及尿布上有无深色尿迹","症状","family"]}}],
 ["nephrotic-syndrome",{"dept":"肾内科","reporter":"patient"}],
 ["newborn-hypoglycaemia",{"dept":"新生儿科","reporter":"family"}],
 ["nutrition-risk",{"dept":"临床营养科","reporter":"patient","fields":{"F02.02":["当前实际食量与平时相比的变化","症状","patient"],"F02.03":["摄入减少的起始时间、持续情况和原因","症状","patient"],"F08.02":["体重改变的时间、方向及可核对的幅度","症状","patient"],"F08.03":["是否有意减重或主动改变饮食","病史","patient"],"F04.01":["有无吞咽困难或饮水呛咳","病史","patient"],"F01.03":["既往或当前使用的补充食品、营养补充剂","病史","patient"]}}],
 ["occupational-noise",{"dept":"职业病科","reporter":"patient"}],
 ["ocd",{"dept":"精神科","reporter":"patient"}],
 ["open-angle-glaucoma",{"dept":"眼科","reporter":"patient"}],
 ["oral-mucositis",{"dept":"肿瘤科","reporter":"patient"}],
 ["ovarian-cyst",{"dept":"妇科","reporter":"patient"}],
 ["ovarian-hyperstimulation",{"dept":"生殖医学科","reporter":"patient"}],
 ["ovulatory-pcos",{"dept":"生殖医学科","reporter":"patient"}],
 ["pancreaticoduodenectomy",{"dept":"普通外科","reporter":"patient"}],
 ["papillary-thyroid-cancer",{"dept":"甲状腺外科","reporter":"patient","since":"1.0.0","fields":{
   "B02.02":["发现肿块的情境","症状","patient"],
   "B03.01":["肿块位置","症状","patient"],
   "B03.02":["肿物触感与疼痛","症状","patient"],
   "B04.03":["术前声音基线","症状","patient"],
   "F04.01":["固体及液体吞咽情况","症状","patient"],
   "H01.02":["平卧及活动时呼吸","症状","patient"],
   "C02.01":["既往颈部手术","病史","patient"],
   "E01.03":["对术后功能的顾虑","病史","patient"]
 }}],
 ["parkinson",{"dept":"神经内科","reporter":"patient"}],
 ["pediatric-gastroenteritis",{"dept":"儿科","reporter":"family","fields":{"G01.02":["询问照护者患儿排便次数、颜色、有无血或黏液","症状","family"],"F05.02":["呕吐开始时间、次数及与进食饮水的关系","症状","family"],"F07.03":["较平时饮水或吃奶的变化","症状","family"],"G04.02":["尿量或湿尿布较平时的变化","症状","family"],"B02.02":["发病前的就餐、旅行或腹泻患者接触情况","病史","family"],"B06.03":["就诊前补液方式或已用药物及时间","病史","family"]}}],
 ["pelvic-endometriosis",{"dept":"妇科","reporter":"patient"}],
 ["penicillin-reaction",{"dept":"变态反应科","reporter":"patient"}],
 ["perforated-duodenal-ulcer",{"dept":"胃肠外科","reporter":"patient"}],
 ["perihilar-cholangiocarcinoma",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["periodontitis",{"dept":"口腔科","reporter":"patient","fields":{"B03.04":["牙龈出血的频次及每次持续情况","症状","patient"],"B04.01":["有无牙龈肿胀、口气变化或牙齿松动","症状","patient"],"F03.01":["咀嚼困难或咬物时的疼痛","症状","patient"],"F06.02":["日常刷牙和邻面清洁方式、频率","病史","patient"],"D01.01":["吸烟状态","病史","patient"],"C01.02":["糖尿病等与牙周状况相关的既往病史","病史","patient"]}}],
 ["perioperative-hypothermia",{"dept":"麻醉与围术期医学科","reporter":"patient"}],
 ["pilonidal-sinus",{"dept":"普通外科","reporter":"patient"}],
 ["pituitary-prolactinoma",{"dept":"内分泌科","reporter":"patient"}],
 ["placenta-previa",{"dept":"产科","reporter":"patient"}],
 ["pleural-empyema",{"dept":"胸外科","reporter":"patient"}],
 ["post-dural-puncture-headache",{"dept":"麻醉与围术期医学科","reporter":"patient"}],
 ["postherpetic-neuralgia",{"dept":"疼痛科","reporter":"patient"}],
 ["postoperative-nausea-vomiting",{"dept":"麻醉与围术期医学科","reporter":"patient"}],
 ["preeclampsia",{"dept":"产科","reporter":"patient","fields":{"D06.06":["末次产检时孕周与当前妊娠情况","病史","patient"],"C01.02":["孕前高血压、肾病和既往妊娠期高血压史","病史","patient"],"I03.02":["头痛的起始、持续时间及演变","症状","patient"],"B04.01":["有无视物模糊、眼前闪光或上腹部疼痛","症状","patient"],"B04.03":["胎动较平时是否减少或改变","症状","patient"]}}],
 ["preop-osa",{"dept":"麻醉与围术期医学科","reporter":"patient","fields":{"I01.05":["打鼾、家人目击呼吸暂停或憋醒情况","症状","patient"],"I02.01":["醒后精神状态及白天困倦","症状","patient"],"I01.03":["夜间症状出现的频率与近期变化","症状","patient"],"C01.02":["是否有高血压或已知睡眠呼吸障碍","病史","patient"],"B06.05":["既往是否使用气道正压装置及使用情况","病史","patient"]}}],
 ["primary-adrenal-insufficiency",{"dept":"内分泌科","reporter":"patient"}],
 ["primary-biliary-cholangitis",{"dept":"肝病科","reporter":"patient"}],
 ["primary-hypothyroidism",{"dept":"内分泌科","reporter":"patient"}],
 ["primary-pneumothorax",{"dept":"胸外科","reporter":"patient","fields":{"B02.03":["胸痛和呼吸不适的起病方式","症状","patient"],"I03.01":["胸痛的侧别和部位","症状","patient"],"H01.02":["气短如何出现、有无进展","症状","patient"],"I04.01":["胸痛对深呼吸、活动的影响","症状","patient"],"C01.02":["既往气胸、慢性肺病史","病史","patient"],"C02.03":["有无近期胸部外伤","病史","patient"],"D01.01":["吸烟状态","病史","patient"]}}],
 ["prostate-hyperplasia",{"dept":"泌尿外科","reporter":"patient"}],
 ["psoriasis",{"dept":"皮肤科","reporter":"patient"}],
 ["pulmonary-embolism",{"dept":"重症医学科","reporter":"patient"}],
 ["pulmonary-tuberculosis",{"dept":"感染科","reporter":"patient"}],
 ["rectal-adenocarcinoma",{"dept":"结直肠外科","reporter":"patient"}],
 ["recurrent-falls",{"dept":"老年医学科","reporter":"patient","fields":{"H08.01":["过去一年与近期跌倒的时间、次数和损伤","病史","patient"],"B02.02":["本次跌倒时在做什么、周围环境如何","病史","patient"],"H08.02":["跌倒前有无头晕、起身不适或步态不稳","症状","patient"],"B04.04":["发作时有无意识丧失或记忆空白","症状","patient"],"H08.03":["是否因害怕再跌倒而减少活动","症状","patient"],"C04.01":["正在使用的药物及近期调整","病史","patient"],"L03.03":["夜间照明、通道及家中其他跌倒因素","病史","patient"]}}],
 ["recurrent-pregnancy-loss",{"dept":"生殖医学科","reporter":"patient"}],
 ["retinal-detachment",{"dept":"眼科","reporter":"patient"}],
 ["rheumatoid-arthritis",{"dept":"风湿免疫科","reporter":"patient","fields":{"I03.01":["关节疼痛的部位及分布","症状","patient"],"B03.04":["晨僵持续多久，多长时间出现一次","症状","patient"],"B03.05":["缓慢活动后僵硬或疼痛的变化","症状","patient"],"H07.02":["扣纽扣、拉拉链等精细活动是否受限","症状","patient"],"C01.03":["既往类似发作及风湿专科就诊经过","病史","patient"],"C04.01":["已用抗风湿药及缓解疼痛的药物","病史","patient"]}}],
 ["sci-rehab",{"dept":"康复医学科","reporter":"patient"}],
 ["sepsis-adult",{"dept":"重症医学科","reporter":"patient","fields":{"B03.07":["发热、寒战及全身不适的发生次序","症状","patient"],"B04.01":["有无咳嗽、尿痛或伤口异常等感染灶线索","症状","patient"],"J01.02":["家属观察到的反应或行为与平时有何不同","症状","family"],"G04.02":["近期排尿量相对平时的变化及资料来源","症状","patient"],"C02.02":["近期手术的部位、时间及术后恢复情况","病史","patient"],"C04.01":["近期抗感染药或免疫抑制药使用情况","病史","patient"]}}],
 ["short-bowel-syndrome",{"dept":"临床营养科","reporter":"patient"}],
 ["shrimp-allergy",{"dept":"变态反应科","reporter":"patient"}],
 ["silicosis",{"dept":"职业病科","reporter":"patient"}],
 ["sinusitis",{"dept":"耳鼻咽喉科","reporter":"patient"}],
 ["stable-angina",{"dept":"心血管内科","reporter":"patient"}],
 ["stress-urinary-incontinence",{"dept":"泌尿外科","reporter":"patient"}],
 ["stroke-rehab",{"dept":"康复医学科","reporter":"patient","fields":{"H03.02":["起坐及从床移到椅子需要怎样的协助","症状","patient"],"H03.03":["平地步行能力和实际可走的距离","症状","patient"],"H07.01":["穿脱衣物时受影响的环节","症状","patient"],"F04.01":["进食、饮水时有无吞咽困难或呛咳","症状","patient"],"C01.03":["卒中发生时间、急性期诊疗及既往康复经过","病史","patient"],"H02.01":["卒中前日常活动情况","病史","patient"],"E05.03":["本人最想恢复的具体活动","症状","patient"]}}],
 ["subcutaneous-lipoma",{"dept":"普通外科","reporter":"patient"}],
 ["substernal-goitre",{"dept":"甲状腺外科","reporter":"patient"}],
 ["sudden-hearing-loss",{"dept":"耳鼻咽喉科","reporter":"patient","fields":{"J02.01":["听力下降的侧别及原有听力水平","症状","patient"],"B02.03":["听力下降的具体起始和变化速度","症状","patient"],"B04.01":["有无耳鸣、眩晕等伴随症状","症状","patient"],"B04.04":["是否伴面部无力、感觉异常等神经症状","症状","patient"],"C01.02":["以往类似发作及耳病史","病史","patient"],"J02.04":["目前能有效交流的方位或书面辅助方式","病史","patient"]}}],
 ["symptomatic-gallstones",{"dept":"肝胆胰外科","reporter":"patient"}],
 ["systemic-lupus",{"dept":"风湿免疫科","reporter":"patient"}],
 ["thermal-scald",{"dept":"烧伤整形科","reporter":"patient","fields":{"B02.02":["热液种类、受伤时间和接触经过","病史","patient"],"I03.01":["疼痛部位和范围","症状","patient"],"I03.03":["灼痛性质和当前程度","症状","patient"],"J03.01":["受伤处或远端有无麻木、感觉减退","症状","patient"],"I04.02":["受伤后有无冲洗、持续多久、用过什么","病史","patient"]}}],
 ["thyroid-nodule",{"dept":"甲状腺外科","reporter":"patient","fields":{"B02.02":["首次发现颈部肿块的情境","症状","patient"],"B03.07":["肿块出现后的大小变化","症状","patient"],"F04.01":["吞咽有无梗阻感或呛咳","症状","patient"],"B04.01":["有无声音嘶哑或呼吸不适","症状","patient"],"D03.07":["既往头颈部放射线暴露","病史","patient"],"D04.04":["家族甲状腺肿瘤相关病史","病史","patient"],"E01.03":["对肿块性质和进一步检查的顾虑","病史","patient"]}}],
 ["tinnitus",{"dept":"耳鼻咽喉科","reporter":"patient"}],
 ["tonsillitis",{"dept":"耳鼻咽喉科","reporter":"patient"}],
 ["transient-tachypnea-newborn",{"dept":"新生儿科","reporter":"family"}],
 ["trigeminal-neuralgia",{"dept":"疼痛科","reporter":"patient"}],
 ["type2-diabetes",{"dept":"内分泌科","reporter":"patient","fields":{"F07.03":["口渴出现后饮水量较平时的变化","症状","patient"],"G04.01":["白天及夜间排尿频次与平时的差别","症状","patient"],"F08.03":["有无非主动体重下降","症状","patient"],"C01.03":["原有2型糖尿病的诊断时间及经过","病史","patient"],"C04.01":["当前降糖用药及用途","病史","patient"],"E02.02":["平时血糖监测方式和近期监测记录","病史","patient"]}}],
 ["ugib",{"dept":"消化内科","reporter":"patient"}],
 ["ulcerative-colitis",{"dept":"消化内科","reporter":"patient"}],
 ["ureteric-stone",{"dept":"泌尿外科","reporter":"patient","fields":{"I03.01":["腰腹痛的侧别及放射部位","症状","patient"],"I03.02":["疼痛起始、间歇及变化","症状","patient"],"F05.01":["疼痛期间的恶心、呕吐","症状","patient"],"B04.01":["发热或寒战的主观感受","症状","patient"],"G04.03":["近期尿色或肉眼血尿","症状","patient"],"C01.02":["既往结石、孤立肾或肾脏疾病史","病史","patient"]}}],
 ["valve-as",{"dept":"心脏外科","reporter":"patient","fields":{"H01.02":["气短与活动、体位的关系","症状","patient"],"B04.01":["活动时有无胸痛、头晕或晕厥","症状","patient"],"H03.03":["目前能走多远，与平时相比的变化","症状","patient"],"C01.03":["既往瓣膜病诊治及复查经过","病史","patient"],"C04.01":["心血管药物及用药目的","病史","patient"],"C05.01":["既往药物过敏反应","病史","patient"]}}],
 ["viral-croup",{"dept":"儿科","reporter":"family"}],
 ["work-related-asthma",{"dept":"职业病科","reporter":"patient","fields":{"H01.01":["上班时咳嗽、喘息、胸闷或气促的表现","症状","patient"],"H01.02":["发作与开工、下班及接触具体作业的时间关系","症状","patient"],"B03.05":["休息日或较长离岗期间症状怎样变化","症状","patient"],"D03.04":["目前及既往工种、具体任务与工作环境","病史","patient"],"D03.08":["可疑粉尘或刺激物、接触时长和采取的防护","病史","patient"],"C01.02":["入职前是否有哮喘、过敏或类似发作","病史","patient"],"C04.01":["缓解性吸入药等既往及当前用药","病史","patient"]}}]
]);
// [question intent, reply topic, ...minimum criteria]. No reference answers.
const clinicalRules=new Map();
function registerClinical(batch){
 for(const [key,items] of Object.entries(batch)){
  if(clinicalRules.has(key))throw Error('重复的专科规则 '+key);
  clinicalRules.set(key,items)
 }
}
// Keep the original clinical boundary even after a newer local template
// becomes the current catalog entry. Each plan carries its frozen definition.
function reviewedScope(d){
 const scope=clinicalScope.get(d?.id);
 return scope&&scope.dept===d.dept&&scope.reporter===(d.reporter||'patient')?scope:null
}
function copdRulesApply(plan){
 const d=Studio.definition(plan);
 return plan.kind==='copd'&&!plan.importedChart&&(!d||(d.id==='copd'&&d.version?.startsWith('1.')&&!!reviewedScope(d)))
}
function clinicalTemplate(plan){
 const d=Studio.definition(plan);
 return plan.kind!=='copd'&&d?.profile&&!plan.importedChart&&reviewedScope(d)?d:null
}
function clinicalBank(d){
 // A new major template edition still needs an explicit clinical review.
 const scope=reviewedScope(d);
 return scope?.fields&&d.kind==='custom'&&d.profile&&d.version?.startsWith('1.')&&compareVersions(d.version,scope.since||'1.1.0')>=0?clinicalRules.get(d.id):null
}
function clinicalFieldMatches(d,c,custom={}){
 const {id,code,item,source,minimum,when,cue}=c;
 const renamed=custom?.[id]?.name?.trim();
 if(renamed&&renamed!==item.name.trim())return false;
 if(minimum!==(c.trial?.minimum||'')||cue!==(item.cue||''))return false;
 // The editor displays the trial trigger when the item has no own trigger.
 if(when!==(item.trigger||'')&&(item.trigger||!c.trial?.trigger||when!==c.trial.trigger))return false;
 if(d?.kind==='copd'||!d)return item.source===source;
 const scope=reviewedScope(d);
 if(!scope)return false;
 if(Object.hasOwn(profileFields,code))return item.name===Studio.basics.get(code)?.name&&source===scope.reporter;
 if(code==='B01.01')return source===scope.reporter;
 const field=scope.fields?.[code];
 return !!field&&item.name===field[0]&&item.stage===field[1]&&source===field[2]&&item.source===field[2]
}
function clinicalFormRow(d,id,fallback){
 if(d?.profile&&id==='A04.02')return 7;
 if(d?.id==='cirrhosis_ascites'&&id==='G02.01')return 10;
 if(d?.id==='depression'&&id==='K04.03')return 38;
 if(/^H01\.0[12]$/.test(id)&&clinicalBank(d))return 26;
 return fallback
}
function reviewHint(plan){
 if(copdRulesApply(plan))return '慢阻肺部分考点支持自动判读，请核对原话。';
 const d=clinicalTemplate(plan);
 if(!d)return '自编或导入的清单可能没有匹配的本机规则。可用主站模型判读或由教师对照原话复核。';
 return clinicalBank(d)?'本机可按问答原文判读一般资料、主诉和本病例的专科考点。请核对原话。':
  '本机仅支持本病例的一般资料和主诉。专科考点请使用模型判读或逐项复核。'
}
function clinicalReply(a){
 return a.length<=300&&substantiveReply(a)&&!/[?？]|拒绝回答|不愿意说|不方便说|无法作答|无可奉告|不知道怎么回答/.test(a)&&
 !/^(?:[好是对行有无呢的啊嗯哦]|可以|好的|谢谢|不清楚|说不清|记不清|知道了|不晓得|没听懂|没听清|不明白|没回答|没说|我|这个|不太清楚|不是很确定|没有听清楚您的问题|想不起来|不太记得|无法回答|没有印象|不记得|不详|不太确定|没法说|不好说|[。！!，,、.\s])+$/.test(a)
}
// Return only a literal substring of the speaker's reply. Profiles provided by
// a caregiver must refer to the patient, not the caregiver's own identity.
function clinicalProfile(code,t){
 const {a,q,role}=t,family=role==='家属';
 const text=a.trim().replace(/[。！!，,\s]+$/,'');
 if(!clinicalReply(a)||/好像|可能|记不|说不准|不清楚|不知道|不确定|忘了|不想说|不记得|大概|不太清楚/.test(text))return '';
 if(family&&/^我(?:叫|是|今年|住在|自己|本人)/.test(text)&&!/^A04|A03\.05/.test(code))return '';
 let m;
 switch(code){
  case 'A01.01':
   if(!/名字|姓名|称呼|叫什么|怎么叫/.test(q)||/联系|病史|家属|药|代述|医生|护士|症状|诊断|亲属|父亲|母亲|丈夫|妻子/.test(q))break;
   m=text.match(/^(?:(?:我|他|她|患者|宝宝|孩子|病人|小孩)?(?:就?叫|叫做|是|的?名字是|姓名是|姓))?([\u4e00-\u9fff]{2,4})$/);
   if(m&&/没有|什么|好了|吃饭|喝水|可以|谢谢|保密|随便|拒绝|正常|忘了|不知道|叫|是|姓名|名字|不|家属|患者|病人|孩子|妈妈|爸爸|本人|儿子|女儿|爱人|老伴|岁|先生|女士|同学|老师|阿姨|叔叔|大爷/.test(m[1]))m=null;
   break;
  case 'A01.02':
   if(/性别|男孩|女孩|男.*女|女.*男/.test(q))m=text.match(/^(?:我|他|她|孩子|宝宝|性别|是|个)*([男女])(?:性|孩[子儿]?|的|生)?$/);break;
  case 'A01.03':
   if(/多大|几岁|年龄|年纪|高寿|出生多久|出生几天/.test(q)&&!/联系|家属|代述|发病|开始|多久前|肿块|伤口/.test(q))
    m=text.match(/^(?:我|他|她|孩子|宝宝|今年|现在|刚|出生|已经|年满|满|有|是|年龄)*((?:[零〇一二两三四五六七八九十百半\d]+(?:周?岁半?|个?月龄?|天|日龄|小时)){1,3})(?:了)?$/);
   if(m&&parseInt(m[1])>130&&/岁/.test(m[1]))m=null;
   break;
  case 'A03.02':
   if(/婚姻|结婚|婚否|婚配|婚恋|已婚/.test(q))m=text.match(/^(?:我|现在|目前|已经|还是|是)*((?:没(?:有)?结婚|未婚|已婚|结婚|离婚|离异|丧偶|再婚|单身)(?:了|的)?)$/);
   break;
  case 'A03.01':
   if(/幼儿园|入园|上学|职业/.test(q)&&/^(?:还没有入园|未入园|学龄前|未入学|还没上学|幼儿园小朋友)$/.test(text))return text;
   if(/职业|工作|上班|做什么的/.test(q)&&/^(?:我是|我做)?(?:行政文员|[\u4e00-\u9fff]{1,8}配粉工|文员|销售|设计师|程序员|建筑工人|快递员|外卖员)$/.test(text))return text;
   break;
  case 'A03.03':
   if(/教育|文化|学历/.test(q)&&/^(?:学龄前|未入学|幼儿园)$/.test(text))return text;
   break;
  case 'A04.01':
   if(!/病史|陈述|谁.*(?:提供|介绍|回答|讲述)|代述/.test(q))break;
   if(family)return /母亲|父亲|妈妈|爸爸|配偶|丈夫|妻子|女儿|儿子|姐姐|哥哥|弟弟|妹妹|家属|爷爷|奶奶|外婆|外公|照护者/.test(text)?text:'';
   if(/^(?:由|是)?我?(?:本人|自己)(?:来)?(?:说|讲|陈述|提供|回答)?的?(?:[，,]家属可以补充)?$/.test(text))return text;
   break;
  case 'A04.02':
   return family&&/为什么|原因|为何|怎么.*代述/.test(q)&&/太小|年幼|年纪小|不会说|说不清|无法|昏迷|不能|不便|失语|困难|意识|听不清/.test(text)?text:'';
 }
 if(m)return m[1];
 if(!['A01.04','A01.05','A03.01','A03.03','A03.04','A03.05','A04.01'].includes(code))return '';
 if(!profilePrompts[code].test(q))return '';
 const f=interviewFacts([{...t,role:'患者'}]).facts[code];
 return f?.status==='asked'&&a.includes(f.value)?f.value:''
}
const profilePrompts={
 'A01.04':/民族|什么族/,'A01.05':/出生地|哪.*出生|出生.*(?:地方|哪|何处)|生在何处/,
 'A03.01':/工作|职业|做什么的|上班|退休/,'A03.03':/学历|文化程度|读[过到]|毕业|上过.*学/,
 'A03.04':/现住|住址|住在|住哪|住什么地方|家在哪/,'A03.05':/联系|通知谁/,'A04.01':/病史|陈述/
};
// Separate retrieval, the question act and sufficiency. A mention inside
// "不知道有没有…" is not affirmative evidence, nor is it a denial.
function uncertainReply(text){
 const a=String(text||'').replace(/(?:听|看|瞧|视物|听着|看着|听得|看得)(?:特别|很|有点|有些|太)?不清楚/g,'');
 return /记不(?:起|得|清|准|住)|(?:回)?想不(?:起来|起了|全|清)|(?:不|没)(?:太|大|是很|怎么|有)?(?:知道|记得|清楚|确定|了解|弄清|留意|注意过|搞清)|说不(?:清|准|出)|答不(?:出|上)|分不清|搞不清|没印象|完全忘了|想不出|无法(?:确定|回忆|确认|判断)|没法(?:确定|回忆|确认|判断)|(?:还?得|需要).{0,5}(?:翻|查|核对|问问).{0,5}(?:药|记录|病历|家|人)|看不出来.{0,10}没量|称不准|叫不上来|不详/.test(a)
}
function openingQuestion(q){
 if(/(?:碰到|遇到|什么时候|什么情况|何时|哪里|什么姿势|什么环境|哪种|在怎样).{0,12}最(?:让|令)?(?:您|你)?(?:难受|困扰|不舒服|不适)/.test(q))return false;
 if(/(?:怎么|什么情况|因为什么|为啥|出了什么事).{0,8}(?:来院|来医院|就诊|住院|住进|看病)|(?:这次|今天|这回).{0,6}(?:来院|来医院|就诊|住院|住进|看病).{0,6}(?:什么情况|怎么回事|什么问题)/.test(q))return true;
 return /主诉|主要.{0,8}(?:不舒服|不适|问题|症状|难受)|哪.{0,6}(?:不舒服|不适|难受)|怎么不舒服|(?:为什么|为啥|什么原因|怎么会).{0,6}(?:来(?:到|咱们|这|我们)?(?:医院|院|门诊|急诊|这里|看病)|住院|就诊|看病)|(?:看病|来院|来医院|就诊|住院).{0,5}(?:原因|为了什么|什么事)|怎么了|最(?:让|令)?(?:您|你|孩子|宝宝|他|她)?(?:难受|困扰|不舒服|不适)/.test(q)
}
function registrationQuestion(q){
 return /紧急联系人|(?:有事|急事|紧急情况|发生意外|万一|需要通知).{0,13}(?:联系|通知)|(?:联系|通知).{0,12}(?:姓名|名字|姓名|关系|电话)|(?:姓名|名字).{0,6}关系|病史.{0,12}(?:陈述|提供|代述)|性别|民族|婚姻状况|文化程度|出生地|怎么称呼|叫什么名字/.test(q)
}
function acceptsRule(rule,a,q){return typeof rule==='function'?rule(a,q):rule.test(a)}
function compatibleReply(c,t){
 if(t.role!==(c.source==='patient'?'患者':'家属')||!clinicalReply(t.a))return false;
 if(/(?:我)?(?:没有?|没能|没太|没怎么|没有完全|不太)(?:听清楚?|听懂|明白)(?:你|您|问题|刚才|说)|(?:能不能|可以|麻烦).{0,6}(?:再说|重复)一遍/.test(t.a))return false;
 if(/隔壁床|其他病人|别的病人|病友/.test(t.a))return false;
 if(c.source==='patient'&&!/家族|亲属|家人|家里|伴侣|支持|照护|父母|同胞|遗传|谁|联系|爱人/.test(c.name)&&
   (nonPatientClaim(t.a)||/^(?:我(?:的)?|俺)?(?:爸爸?|妈妈?|老婆|老公|父亲|母亲|爱人|老伴|妻子|丈夫|儿子|女儿|姐姐|弟弟|哥哥|妹妹)(?!说|看|发现|告诉|觉得|提醒|帮)/.test(t.a)))return false;
 return true
}
// Avoid confusing a rough estimate with a missing answer. "没量过，但比
// 平常多一倍" may meet a comparison requirement. Do not infer the volume.
function unknownFor(c,t){
 if(/药|化疗/.test(c.name)&&/(?:正在|每天|新加|做了|加了|一直|这次|用了|换了|改为)[^，。]{0,22}(?:降压药|降血糖药|利尿药|利尿剂|吸入药|抗凝药|化疗|铂)/.test(t.a)&&
   /[，,。；;][^，,。；;]{0,10}(?:名字|药名|叫什么|名称)/.test(t.a)&&!uncertainReply(t.a.split(/[，,。；;]/)[0]))return false;
 if(c.code==='A04.02'&&t.role==='家属'&&/年幼|太小|儿童|年龄|言语|说话|表达/.test(t.a))return false;
 return uncertainReply(t.a)||/^(?:我|还|也|都|完全|真的?|这个|实在|早就|给|已经|暂时|有些|这会儿)*(?:忘记了?|忘了?|没数过?|没量过?|没算过?|没测过?|没看过?|没印象|没法回答|不方便说|不愿意说)[了的呀啊吧。！!，,、.\s]*$/.test(t.a)
}
function oralParts(ts){
 const parts=ts.map(t=>({turn:t.id,text:t.a}));
 return {parts,value:parts.map(p=>p.text).join('　'),evidence:parts.map(p=>p.turn),spoken:true}
}
// These paired cues are semantic dimensions of an item, not patient facts.
// Only consecutive, topic-linked replies from the same speaker may be combined.
const oralFacets=[
 [/起身|站立|站稳|起床/,/起身|站|起床|起来|坐起|椅子|头晕|眼前/,/晕|站|扶|稳|眼前|发黑|打晃/],
 [/尿量|小便量/,/小便|尿量|尿壶|尿布|排尿|尿多|尿少/,/尿|毫升|壶|量过|少|多|估计|估摸|刻度/],
 [/尿液外观|尿色|泡沫/,/尿|小便|泡沫/,/泡沫|泡泡|水泡|黄色|浑浊|清亮|印子/],
 [/胎动/,/胎动|宝宝.{0,8}动|孩子.{0,8}动|肚子.{0,6}动/,/动|感觉到|没觉得少/],
 [/血糖/,/血糖|血糖仪|测糖/,/血糖仪|测|空腹|餐后|毫摩尔/],
 [/血压|呼吸暂停|睡眠呼吸/,/血压|呼吸停|呼吸暂停|睡眠呼吸/,/血压|呼吸停|呼吸暂停|睡眠呼吸/],
 [/月经|经量|行经|痛经/,/月经|例假|经期|来潮|大姨妈|痛经/,/干净|经期|月经|姨妈|疼|痛|天|量|少|多/],
 [/饮水|喝水|吃奶|奶量/,/喝水|喝.{0,5}水|饮水|喝奶|吃奶/,/奶|喝|少了|多了|毫升|半份|一半/],
 [/饭量|食量|进食量|每餐/,/吃|饭|每餐|一顿|饭碗/,/碗|顿|一半|少了|吃/],
 [/清洁|刷牙/,/刷牙|牙线|牙缝|邻面清洁/,/刷|牙线|清洁/],
 [/夜间|夜醒|睡眠|入睡|失眠/,/睡|夜里|弄醒|醒来|夜间/,/睡|痒醒|晚上|夜里|夜灯|难眠/],
 [/照明|通道|跌倒因素/,/照明|亮吗|夜间|灯光|灯|绊脚|通道/,/灯|绊|垫子|黑|滑|通道/],
 [/站立|下床|起坐|转移|移到|卧床|活动受限|减少活动/,/床|椅子|下地|活动|坐起|扶|起来/,/扶|搭把手|床|帮|活动|坐起|能走|不能走/],
 [/精细活动|手指|穿衣|纽扣/,/衣服|穿衣|扣子|纽扣|拉链|手指/,/扣|拉链|手指|穿衣/],
 [/行为|反应|意识/,/说话|反应|回答|行为|意识/,/回答|回话|反应|问他|问她|慢了|清醒|迷糊/],
 [/交流|听力/,/听|说话|交流|写字|耳朵/,/听|写给|耳朵|说话/],
 [/工作|离岗|休息日/,/工作|休息日|下班|放假|周末|车间|休假/,/歇|休息|加重|好转|喘|咳|轻了|松快/],
 [/支持者|支持系统|困难时|求助/,/难受|心里|不好受|陪|倾诉|说说话|求助|找谁|想到谁/,/姐|哥|弟|妹|友|妈|爸|母|父|伴|儿子|女儿|陪|爱人|配偶|丈夫|妻子|帮忙/],
 [/光|车灯/,/灯|光|开车|车灯|夜间/,/光|灯|车|刺眼|看不清/],
 [/眼痒|流泪|咳嗽|喘息/,/眼|咳|喘|流泪/,/痒|泪|咳|喘/],
 [/平卧|坐起|躺平/,/躺|平卧|坐起|坐着/,/憋|喘|躺|坐起|缓解/],
 [/接触史|接触者/,/身边|接触|周围|碰面|一起|同事/,/同事|亲戚|同学|同房|家人|朋友|接触|碰面/],
 [/肿块|包块|脖子|颈部/,/肿|包|鼓|脖子|颈部|疙瘩|乳房/,/包|鼓|脖|颈|乳房|肿|镜子|躺|缩|摸/],
 [/消退|回纳|脱出/,/肿|包|鼓|排便|解完|推|缩/,/推|缩回|脱出|鼓出/],
 [/冲洗|降温/,/处理|冲|抹|冷却|敷|洗/,/水|冲|抹|洗|敷|涂/],
 [/跌倒|着地|摔倒|头部受伤|撞击/,/倒|跌|摔|碰|撞|磕|地面/,/滑|摔|倒|碰|撞|磕|着地|着的地/],
 [/最后正常|末次正常|首次发现异常/,/最后|正常|好好的|发现|发觉|不对劲/,/正常|[点时分]|[0-9][:：]/],
 [/胸痛|腹痛|疼痛|疼|腰痛|肢体痛|放射|活动及休息|痛起|转移顺序/,/疼|痛|放射|胸口|腰|肚|歇|停下|坐下/,/疼|痛|歇|上楼|腰|肚|胸口|针扎|还疼|串|脐|没断/]
];
function distinctAnswers(t,u){
 if(t.role!==u.role||u.id!==t.id+1||t.q===u.q||t.a===u.a||
    /更正|刚才说错|记错|前面说错|不对[，,。]|说反了|改口/.test(t.a+u.a))return false;
 const no=/^(?:我|一直|并|从来|平时|现在|目前|都|还|也|真的?|完全)*(?:没(?:有)?|从未|不|无|不是|否认)(?:过|的|了|啊|呀|呢|吧)?[。！!，,、.\s]*$/;
 if(no.test(t.a)||no.test(u.a))return false;
 const period=/以前|原来|从前|之前|最初|平[常时]|起先|最开始|原先|一开始|上次|最早|先是/;
 const now=/现在|这(?:几|阵|回|次|周|星期)|今天|后来|接着|最近|目前|那时|随后|第一次/;
 const shift=period.test(t.q+t.a)&&now.test(u.q+u.a);
 const noSide=/左|右/;
 const oppose=(x,y)=>x.test(t.a)&&!y.test(t.a)&&!x.test(u.a)&&y.test(u.a)||y.test(t.a)&&!x.test(t.a)&&x.test(u.a)&&!y.test(u.a);
 if(!shift&&noSide.test(t.a)&&noSide.test(u.a)&&oppose(/左/,/右/)&&!/跑|串|放射|变过|蔓延/.test(u.q))return false;
 if(!shift&&oppose(/(?:多了|增加|增多)/,/(?:减少|变少|少了)/))return false;
 const polarity=a=>Array.from(a.matchAll(/(没有?|不|否认|未|无|有|会|是|很|总是)(?:再|感觉|出现|觉得|发生|过|得|会|怎么|一点|明显)*(发热|发烧|流泪|咳嗽|胸痛|胸疼|腹痛|肚子疼|头晕|晕倒|痛经|眼痒|气喘|喘|咳|吸烟|抽烟|高血压|糖尿病|过敏|疼痛|疼|痛)/g),m=>[m[2],/^(?:没|不|否认|未|无)/.test(m[1])]);
 if(!shift&&polarity(t.a).some(([feature,neg])=>polarity(u.a).some(([item,no])=>feature===item&&neg!==no)))return false;
 return true
}
// Validate that two answers provide *different* parts of a requirement.
// Numerical values must be paired with their clinical subject. This also
// prevents a neighbouring duration becoming a frequency or medication dose.
function complementary(c,t,u){
 const q=t.q+' '+u.q,a=t.a+' '+u.a;
 const cues=[
  [/平卧.*肿块|缩小.*回纳/,/躺|平卧/,/小了|变小|消退|缩小/,/自行|自己|手推|推回|缩回/],
  [/活动时.*胸痛/,/活动|跑|走|爬楼|上楼/,/晕|黑|胸痛|胸口/,/晕厥|晕倒|胸口|胸疼|胸痛/],
  [/吸烟状态/,/烟/,/不抽|戒|不吸|在抽|吸烟/,/戒|支|包|年|根/,/以前|过去|原先/],
  [/站立不稳|起身.*头晕/,/站|起来|起身|坐起/,/晕|发黑|眩晕/,/扶|站稳|晃|稳住|摔/],
  [/时间及是否持续|时间.*持续情况/,/疼|痛|发作/,/[零一二两三四五六七八九十半0-9]+(?:个)?(?:小时|钟头|分钟|天|周|月|点|时)/,/持续|一直|没断|时好时坏|间断|阵发|没停|还疼/],
  [/发现.*情境|发现.*经过/,/发现|注意到|看到|摸到/,/镜子|洗澡|洗脸|触摸|体检|检查|照片|拍照|提醒|发现/,/块|包|肿|鼓|脖|颈|隆起/],
  [/胎动.*变/,/胎动|宝宝.*动|肚子里.*动/,/有动|胎动|踢|在动/,/没.{0,4}少|平常|以往|和平时|没变|减少|变少|明显多/],
  [/行经.*天数|经期.*变化/,/行经|经期|月经|例假|干净/,/[零一二两三四五六七八九十半0-9]+天|一周/,/[零一二两三四五六七八九十半0-9]+天|一周/,/干净|结束|来.{0,3}天/],
  [/痛经.*影响/,/月经|经期|痛经|例假/,/痛|疼/,/耽误|上班|活动|工作|请假|休息|上学|影响/],
  [/饮水量|饮水或吃奶|喝水量|奶量/,/饮水|喝|吃奶/,/喝|奶|少了|少多了/,/喝|一半|半份|毫升/],
  [/接触史/,/身边|接触|周围|上一次|碰面/,/发热|发烧|症状|咳|感染/,/碰面|一[起块]|开会|接触|见面/],
  [/车灯|强光/,/光|车灯|开灯/,/晚上|夜间|车|光|太阳/,/刺眼|看不清|更糊|更模糊/],
  [/有效交流|书面辅助/,/说话|听|交流/,/左|右|字|纸/,/听得清|听清|写给|看字|听得到/],
  [/经量.*变化/,/月经|经量/,/多|少|改变|变化/,/干净|结束|经期/],
  [/夜间照明|通道.*跌倒/,/照明|亮吗|夜间|灯光|灯|绊脚|通道/,/灯|亮|看不清|摸黑/,/地毯|绊|垫子|滑|杂物|台阶/],
  [/规律.*变化/,/痛|疼/,/[点时分天周月]|钟头/,/[点时分天周月]|钟头/,/痛|疼/],
  [/肿物脱出.*回纳/,/肛|排便|大便|推回/,/鼓|包|肿|出来|脱出/,/缩回|推|回去|回纳/],
  [/尿液外观|泡沫变化/,/尿|小便/,/泡泡|泡沫/,/泡沫|泡泡/],
  [/睡眠|入睡|夜间醒/,/睡|痒|醒/,/痒醒|睡不着|难眠|早醒|夜醒|醒了/,/次|晚|天|夜|回|小时/],
  [/血糖监测/,/血糖|测糖/,/血糖仪|指尖|采血|在家测|自测|自己测/,/[零一二两三四五六七八九十百0-9]+[.点上下左右多次]?|高于|低于|正常/],
  [/行为.*平时|反应.*不同/,/反应|回答|说话|行为/,/不一样|反应|回答|问他|问她|说话|慢了/,/反应|回答|回[话答]|变慢|慢了|等一|过一会/],
  [/起坐.*椅子|移到椅子/,/床|坐起/,/坐起|起来|起身/,/扶|挪到|搭把手|过去|搬|协助|自己移/],
  [/食量.*变化|进食量.*比/,/吃|饭|一顿/,/碗|克|一半|两|份|个馒头/,/吃|碗|克|一半|两|份|个馒头/],
  [/工作.*变化|休息日|离岗/,/休息日|歇|假|离岗|离开|几天.{0,3}(?:不[进去]|不上)|周末/,/好些|松快|重|轻|加剧|缓解|没变/,/咳|憋|喘|气短/],
  [/头部受伤.*撞击/,/摔|撞|倒|碰|磕/,/小时|分钟|钟头|点|刚才|昨天|今天|昨晚/,/脑|头|额|太阳穴/,/磕|撞|摔|碰/],
  [/卧床.*活动/,/床|下地|活动/,/卧床|在床|躺|固定/,/下地|站起|走|活动|起不来/],
  [/支持者|需要支持/,/想找|陪|求助|倾诉|心里|困难/,/姐|哥|弟|妹|友|家人|妈|爸|母|父|伴|儿子|女儿|配偶|丈夫|妻子/,/找到|联系|能来|愿意|陪伴|陪我/]
 ];
 const earlier=/以前|之前|原来|原先|从前|平[时常]|过去|先前|原本/,later=/现在|这[阵回几]|今天|昨天|昨日|目前|最近|才干净/;
 return cues.some(([name,question,one,two,extra])=>name.test(c.name)&&question.test(q)&&one.test(t.a)&&two.test(u.a)&&(!extra||extra.test(a))&&
  (!/行经.*天数|食量.*变化|经期.*变化|规律.*变化/.test(c.name)||earlier.test(t.a+t.q)&&later.test(u.a+u.q))&&
  (!/起坐.*椅子/.test(c.name)||/椅子|转移/.test(u.q)))
}
function pairedSupport(c,t,u,rule){
 if(!rule||!distinctAnswers(t,u)||!compatibleReply(c,t)||!compatibleReply(c,u)||unknownFor(c,t)||unknownFor(c,u))return null;
 const q=t.q+' '+u.q,a=t.a+' '+u.a;
 if(/休息日|较长离岗/.test(c.name)&&!/休息日|休假|周末|几天|离岗|离开|不去|不上班|放假/.test(q))return null;
 if(/经量.*更换/.test(c.name)&&!/卫生|用[品量]|换|巾|垫/.test(u.a+u.q))return null;
 if(/行经.*天数/.test(c.name)&&!/干净|出血|结束|[一二两三四五六七八九十0-9]天/.test(t.a))return null;
 if(/饮水|喝水|吃奶|奶量/.test(c.name)&&(!/饮水量|饮水或吃奶|喝水量|奶量/.test(c.name)||/呕|吐|尿|拉肚|大便|进食|措施/.test(q)||/呕|吐|尿|拉肚|大便/.test(a)))return null;
 if(/睡眠|入睡|夜间醒/.test(c.name)&&!/睡|醒|次|频率|夜|天|晚|多久|几回/.test(u.q))return null;
 if(/吸烟状态/.test(c.name)&&(!/停|戒|抽|吸烟|烟量/.test(u.q)||!/戒|烟|支|包|根/.test(u.a)))return null;
 if(/头部受伤.*撞击/.test(c.name)&&!/磕|碰(?!到?以?后|完)|撞|摔|着地|打到/.test(u.a))return null;
 if(complementary(c,t,u))return {certain:true,anchor:true,explicit:true};
 const facets=oralFacets.filter(([name])=>name.test(c.name));
 const touches=(row)=>acceptsRule(rule[0],row.q,row.q)&&acceptsRule(rule[1],row.a,row.q);
 const first=touches(t),second=touches(u);
 const anchor=facets.some(([,topic,reply])=>topic.test(q)&&reply.test(a));
 if(!anchor&&!(first&&second))return null;
 const link=/^(?:再|那|还|您说|你说|刚才|后来|当时|现在|以前|是|有|没|在|这|上[一回次]|多少|多久|跟|和|另外|要是|大概|您是|您估|当|拿|一[天次]|不按|解完|疼|平时|得|您和|最|过去|第|能|会|冲|您还|您看|想)/;
 const next=second||facets.some(([,topic,reply])=>topic.test(u.q)&&reply.test(u.a))||
   link.test(u.q)&&/(呢|哪|多少|多久|还|变化|时候|能|那|几|记|多少|上[一回次]|躺|松快|怎么|不一样|陪|休息|灯|多长|以前|区别|比|为什么|影响|站稳|喝|没|发现|什么|位置|先|多少|谁|时间|过吗)/.test(u.q);
 if(!next||!first&&!facets.some(([,topic,reply])=>topic.test(t.q)&&reply.test(t.a)))return null;
 if(!first&&!second&&!anchor)return null;
 const expected=rule.slice(2);
 const ruleOk=acceptsRule(rule[1],a,q)&&expected.length>0&&expected.every(test=>acceptsRule(test,a,q));
 const certain=anchor&&ruleOk&&expected.some(test=>!acceptsRule(test,t.a,t.q))&&
   (first&&second||anchor&&facets.some(([,topic,reply])=>reply.test(t.a)&&reply.test(u.a)));
 return {ruleOk,certain,anchor,first,second}
}

function clinicalAssessment(plan,d,selected,turns,complete,custom){
 const bank=clinicalBank(d),byId=new Map(),extras=[];
 const details=turns.filter(t=>!openingQuestion(t.q)&&!registrationQuestion(t.q));
 const test=(rule,text,q)=>typeof rule==='function'?rule(text,q):rule.test(text);
 const target=(role,t)=>t.role===(role==='patient'?'患者':'家属');
 const rows=new Map(selected.map(c=>[c.id,c]));
 const chief=Studio.state(plan,'B01.01');
 const patientObservation=t=>d.id!=='heart-failure'||t.role!=='患者'||!nonPatientClaim(t.a);
 const openings=turns.filter(t=>target(chief.source,t)&&clinicalReply(t.a)&&patientObservation(t)&&
  openingQuestion(t.q)&&!unknownFor(chief,t)&&
  t.a.length>=4&&!/^(?:我)?(?:没什么|没有|无)(?:特别|明显)?(?:不适|不舒服|问题|症状)?[。！!]*$/.test(t.a));
 // A checked chief complaint needs its own evidence row. An unchecked one
 // can still appear as a supplement, never as an additional scored item.
 if(rows.has(chief.id)&&chief.mode!=='closed'&&chief.source!=='document'&&chief.value&&
    clinicalFieldMatches(d,chief,custom)&&d.version?.startsWith('1.')){
  const probes=turns.filter(t=>target(chief.source,t)&&openingQuestion(t.q));
  const context=probes.map(t=>t.id);
  const replies=openings.filter(t=>compatibleReply(chief,t)&&
    /痛|疼|喘|咳|痰|憋|闷|吐|呕|热|烧|晕|乏力|无力|麻木|出血|血便|黑便|便血|腹泻|拉肚子|睡不|睡眠|难受|不适|不舒服|吃不|看不|视物|模糊|瘙痒|水肿|肿胀|肿块|疙瘩|结节|包块|鼓包|肿物|长.{0,4}(?:包|块|东西)|摸.{0,8}包|化疗|手术|开刀|穿刺|摔|受伤|骨折/.test(t.a));
  if(replies.length&&new Set(replies.map(t=>t.a)).size===1){
   const t=replies[0],timed=/昨天|今天|早上|今早|前天|刚才|前几天|这几天|上个?[周月]|上星期|[\d一二两俩三四五六七八九十半几]+(?:多|来)?个?(?:分[钟]?|小时|钟头|天|日|周|月|年|星期|点|礼拜)/.test(t.a);
   byId.set(chief.id,{status:timed?'ok':'partial',context,reason:timed?'已询问就诊原因，原话中有主要表现和时间。':'已取得就诊原因，起病时间仍需核实。',...oralParts([t])})
  }else if(context.length){
   const uncertain=probes.every(t=>unknownFor(chief,t));
   byId.set(chief.id,{status:uncertain?'partial':'review',information:uncertain?'unknown':'review',context,askedTurns:context,
    value:'',evidence:[],reason:uncertain?'已询问就诊原因，回答不详。':'已询问就诊原因，需核对原话。'})
  }
 }
 if(chief.mode!=='closed'&&chief.source!=='document'&&!rows.has(chief.id)&&clinicalFieldMatches(d,chief,custom)&&new Set(openings.map(t=>t.a)).size===1){
  const t=openings[0];
  extras.push({id:'chief',code:chief.code,name:'主诉',row:9,source:chief.source,status:'ok',value:t.a,evidence:[t.id],turn:t,supplement:true})
 }
 // Multiple questions on the same topic may contradict one another. Keep all
 // associated turns available for review rather than taking the last reply.
 for(const c of selected){
  const {id,code,source}=c,rule=bank?.[code],profile=Object.hasOwn(profileFields,code);
  if(source==='document'||c.mode==='closed'||!c.value||(!profile&&!rule))continue;
  if(!clinicalFieldMatches(d,c,custom)){
   byId.set(id,{status:'review',value:'',evidence:[],context:[],reason:'本项定义或判读条件已变更，请按新要求复核原话。'});continue
  }
  const relevant=[],hits=[],unsure=[];
  for(const t of profile?turns:details){
   if(!target(source,t)||/还有什么.{0,10}(?:问到|补充)|还有别的.{0,6}补充|谢谢.{0,8}配合/.test(t.q))continue;
   if(profile){
    const value=clinicalProfile(code,t);
    if(value)hits.push({t,value,status:'ok'});
    continue
   }
   if(!test(rule[0],t.q,t.q))continue;
   relevant.push(t.id);
   if(unknownFor(c,t)){if(patientObservation(t)&&!nonPatientClaim(t.a))unsure.push(t.id);continue}
   if(!compatibleReply(c,t)||!patientObservation(t)||!test(rule[1],t.a,t.q))continue;
   const status=rule.slice(2).every(r=>test(r,t.a,t.q))?'ok':'partial';
   hits.push({t,value:t.a,status})
  }
  const answer=hits[0],evidence=hits.map(h=>h.t.id),context=uniq([...relevant,...evidence]);
  // The first answer may be a broad clue, followed by a practice prompt and
  // then an actual question. Join complementary replies only. Never take an
  // anatomical detail, denial or measurement from the question or prompt.
  if(!profile&&d.id==='papillary-thyroid-cancer'&&hits.length===2&&rule.length===4){
   const [first,last]=hits.map(h=>h.t);
   const gap=turns.slice(first.id,last.id-1);
   const linked=!gap.length||gap.length===1&&target(source,gap[0])&&
     /提示|求助|卡住|接着问|怎么问|接下来问|追问/.test(gap[0].q)&&
     /^(?:我|您|你)?(?:再)?(?:指给[你您]看|可以|好的|好|说不清|也不太会说|不知道怎么说|不知怎么说|给你指一下|不知道|不知道该怎么说)[吧啊呀呢了.。，！! ]*$/.test(gap[0].a);
   const dims=t=>rule.slice(2).map(test=>acceptsRule(test,t.a,t.q));
   const f=dims(first),g=dims(last);
   const complementary=f[0]!==g[0]&&f[1]!==g[1]&&f[0]!==f[1];
   const refined=code==='B03.01'&&f[0]&&!f[1]&&g[0]&&g[1]&&
     !(/前|正面/.test(first.a)&&/背|后面/.test(last.a))&&!(/背|后面/.test(first.a)&&/前|正面/.test(last.a));
   if(linked&&(complementary||refined)&&['B03.01','B03.02','F04.01','H01.02'].includes(code)&&
      !/说错|记错|更正|说反|改口/.test(first.a+last.a)){
    byId.set(id,{status:'ok',context,reason:'两次提问分别取得了本项所需的资料。',...oralParts([first,last])});continue
   }
  }else if(!profile&&rule&&hits.length<=2&&d.id!=='papillary-thyroid-cancer'){
   const groups=[];
   for(let k=1;k<details.length;k++){
    const t=details[k-1],u=details[k];
    if(!target(source,t)||!target(source,u)||!evidence.every(x=>x===t.id||x===u.id))continue;
    const group=pairedSupport(c,t,u,rule);
    if(group?.certain&&(!hits.length||hits.length>1||hits[0].status==='partial'||group.explicit))groups.push([t,u])
   }
   if(groups.length===1){
    const ts=groups[0];
    byId.set(id,{status:'ok',context,reason:'相邻问答相互补充，合并原话后已覆盖本项要求。',...oralParts(ts)});continue
   }
  }
  if(!hits.length){
   // A patient can volunteer a concern while answering an unrelated opening.
   // Require an explicit first-person fear about a postoperative function.
   // Keep only the declarative sentence; a question alone is not evidence.
   if(d.id==='papillary-thyroid-cancer'&&code==='E01.03'&&!unsure.length){
    const volunteered=[];
    for(const t of turns.filter(t=>target(source,t)&&!relevant.includes(t.id))){
     for(const sentence of t.a.match(/[^。！？!?；;]+(?:[。！？!?；;]|$)/g)||[]){
      const s=sentence.trim();
      if(!/^我(?:真的?|有点|还是|一直|最|就|特别|挺|很|也|主要|尤其)*(?:怕|害怕|担心|担忧)/.test(s)||
         !/术后|手术后|开完刀|做完手术|以后|往后|将来/.test(t.a)||
         !/嗓|声音|变哑|说话|唱歌|吞咽|进食|呼吸/.test(s)||/家人|妈妈|爱人|父亲|母亲|孩子|儿子|女儿/.test(s)||
         !compatibleReply(c,{...t,a:s})||unknownFor(c,{...t,a:s}))continue;
      volunteered.push({t,s})
     }
    }
    if(volunteered.length===1){
     const {t,s}=volunteered[0];
     byId.set(id,{status:'ok',value:s,context,evidence:[t.id],spoken:true,volunteered:true,reason:'患者主动表达术后功能顾虑，未计为护生主动提问。'});continue
    }
   }
   if(unsure.length){
    byId.set(id,{status:'partial',information:'unknown',value:'',context,evidence:unsure,
     reason:'已提问，答者未能确认该项资料。保留提问记录，不作肯定或否定结论。'});continue
   }
   if(code==='A03.02'&&c.value==='不适用'&&d.reporter==='family'){
    byId.set(id,{status:'skip',reason:'此病例婚姻状况不适用。',context:[],evidence:[],value:''});continue
   }
   byId.set(id,{status:!complete&&!relevant.length?'skip':'review',value:'',context,evidence:[],
    reason:relevant.length?'定位到相关提问，未找到能够核实本项的回答。':complete?'未识别到来源相符的明确问答，请复核原文。':'片段未覆盖本项，暂不评价。'});continue
  }
  if(new Set(hits.map(h=>h.value)).size>1){
   byId.set(id,{status:'review',reason:'多轮回答不同，请合并核实后判定。',value:'',evidence:[],context});continue
  }
  byId.set(id,{status:answer.status,value:answer.value,context,evidence,spoken:true,
    reason:answer.status==='ok'?'提问和回答与本项要求相符，请核对原话。':'已取得部分信息，尚未满足完整要求。请核对并追问。'})
 }
 // A removed scoring item is not automatically an excluded record field.
 // Unscored, explicitly open profile fields still require a literal answer.
 for(const {id} of profileItems(plan)){
  if(rows.has(id)||!plan.entries[id])continue;
  const c=Studio.state(plan,id);
  if(c.mode==='closed'||c.source==='document'||!clinicalFieldMatches(d,c,custom))continue;
  const answers=turns.filter(t=>target(c.source,t)).map(t=>({t,value:clinicalProfile(c.code,t)})).filter(x=>x.value);
  if(new Set(answers.map(x=>x.value)).size!==1)continue;
  const {t,value}=answers[0];
  extras.push({id,code:c.code,name:c.name,row:c.row,source:c.source,status:'ok',value,evidence:[t.id],turn:t,supplement:true,spoken:true})
 }
 return {byId,extras}
}
