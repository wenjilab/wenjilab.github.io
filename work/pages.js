// Shared by the site builder and the browser. Only these fixed slugs can be published.
const docs=[['patient','AISP 患者提示词'],['summary','考生摘要'],['collection','资料采集提纲'],['author','病例编制指令'],['reference','参考病历'],['scribe','病历生成指令'],['actual','实际采集草稿']];
function pageViews(){
 const results={charts:'图表总览',detail:'考点明细',compare:'记录对比',review:'病历对照',draft:'采集病历',paper:'病历打印'};
 const views=new Map([
  ['',{page:'home',title:'病历编制'}],
  ['cases',{page:'cases',title:'病例库'}],
  ['admin',{page:'admin',title:'教学管理'}],
  ['evaluate',{page:'evalHome',title:'问诊评价'}],
  ['build/information',{page:'info',title:'一般信息',local:true}],
  ['build/checklist',{page:'form',title:'问诊清单',local:true}],
  ['build/record',{page:'record',title:'生成病历',local:true}]
 ]);
 for(const [doc,title] of docs)views.set('build/documents/'+doc,{page:'docs',doc,title,local:true});
 for(const prefix of ['evaluate','demo']){
  const demo=prefix==='demo',kind={demo,local:!demo};
  views.set(prefix+'/records',{...kind,page:'data',title:'问诊记录'});
  for(const [tab,title] of Object.entries(results)){
   views.set(demo&&tab==='charts'?'demo':prefix+'/'+tab,{...kind,page:'results',tab,title})
  }
 }
 return views
}
