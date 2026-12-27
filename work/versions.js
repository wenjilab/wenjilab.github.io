// One entry per published website version, newest first. Dates use UTC+8.
// Keep past entries literal so a future APP_VERSION never relabels an old release.
const websiteReleases=[
 ['2.9.3','2026-12-27','问迹欢迎动画',
  '首次进入时，问迹标志随心电线逐笔绘成。动画可跳过，也可在版本记录中重播。病例库在后台加载，刷新和站内切换无需重看。'],
 ['2.9.2','2026-12-26','刷新后继续工作',
  '刷新原标签页后可继续编辑病历、恢复已保存的草稿，或查看同一份问诊评价。分享网址不会附带本机记录。鼠标移到卡片上时，整张卡片高亮，文字不再显示下划线。'],
 ['2.9.1','2026-12-26','页面直达与版本记录',
  '病例库、问诊评价和教学示例的网址去掉了 #，旧链接仍可使用。左上角标志改为返回主页的图片链接，点击版本号可查看上线日期和新增功能。'],
 ['2.9.0','2026-12-26','教学页面导航',
  '新增可直接分享的页面链接、浏览器前进与后退支持和开发者联系方式。加深导航与正文配色。'],
 ['2.8.2','2026-12-26','横向专科选项卡',
  '细分专科横向排列，“全部”固定在最左侧。小屏幕可左右滑动或点击箭头浏览。'],
 ['2.8.1','2026-12-26','按细分专科筛选',
  '选择专科大类后，可继续按细分专科筛选病例，也可同时使用关键词和收藏筛选。'],
 ['2.8.0','2026-12-26','课堂演示',
  '新增演示模式、内容缩放和可收起的侧栏。优化图表与问答原文的联动，方便课堂讲解。'],
 ['2.7.0','2026-12-26','专科病例扩充',
  '病例库扩充至 43 个专科、172 个模拟病例。新建病历可生成患者一般资料，搜索支持简称和拼音。'],
 ['2.6.0','2026-12-26','问诊评价欢迎页',
  '可按记录名或病历名搜索，点击“本次评价”中的记录回看图表与评分。启用问迹 WENJI 标志。'],
 ['2.5.0','2026-12-26','病历编制欢迎页',
  '新增“本次编辑”列表。编辑期间每 5 分钟保存一次，提示病历名称和保存时间，支持恢复草稿。'],
 ['2.4.0','2026-12-26','本地数据管理',
  '病例方案、问诊记录与评价结果自动保存在当前浏览器，可在“本地数据”中查找、继续编辑、导出或删除。'],
 ['2.3.1','2026-12-26','问迹网页版上线',
  '开放病历编制和问诊评价。可选择模拟病例、生成 AISP 患者提示词、导入问诊文本、查看图表并导出反馈。']
];

function versionHistory(){
 const entries=websiteReleases.map(([version,date,title,changes])=>{
  const current=version===APP_VERSION;
  return `<li class="release-entry"${current?' aria-current="true"':''}>
   <div class="release-meta"><strong>v${esc(version)}</strong>${current?'<span>当前版本</span>':''}
    <time datetime="${esc(date)}">上线日期　${esc(date)}</time></div>
   <h3>${esc(title)}</h3><p>${esc(changes)}</p>
  </li>`
 }).join('');
 const replay=online&&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches?btn('playIntro','重播欢迎动画','','soft'):'';
 modal('版本记录','<ol class="release-list">'+entries+'</ol>',replay+btn('close','关闭','','primary'),'release-dialog')
}
