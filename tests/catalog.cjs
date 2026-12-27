const {makeHarness,readScripts,fixtureScripts}=require('./smoke.cjs');
const {strict:assert}=require('node:assert');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const project=path.resolve(__dirname,'..');
const read=f=>fs.readFileSync(path.join(project,f),'utf8');
const json=x=>JSON.parse(JSON.stringify(x));
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'aisp-fixture-'));
function rebuild(expect=true){
 const result=spawnSync(process.env.PYTHON||(process.platform==='win32'?'python':'python3'),['build.py'],{cwd:directory,encoding:'utf8'});
 if(!expect){assert.notEqual(result.status,0);return}
 assert.equal(result.status,0,result.stderr);
 const m=JSON.parse(fs.readFileSync(path.join(directory,'dist/data/index.json')));
 const data=JSON.parse(fs.readFileSync(path.join(directory,'dist/data/catalog.'+m.revision+'.json')));
 assert.equal(data.cases.length,m.count);
 return data
}
function write(d){
 fs.writeFileSync(path.join(directory,'cases',d.id+'--'+d.version+'.json'),JSON.stringify(d))
}
async function catalogTest(){
 const offline=readScripts(path.join(project,'offline.html')),onlineScript=readScripts(path.join(project,'dist/index.html'));
 const app=makeHarness(),{run,ctx,click,get,document}=app;
 assert(!offline.includes("fetch(siteRoot+"));
 assert(!onlineScript.includes('const LIBRARY_SEED='));
 assert(read('offline.html').includes("connect-src 'none'"));
 assert(read('dist/index.html').includes("connect-src 'self'"));
 const dirMeta=JSON.parse(read('dist/data/index.json'));
 const currentBatch=JSON.parse(read('dist/data/catalog.'+dirMeta.revision+'.json'));
 assert.equal(dirMeta.count,currentBatch.cases.length);
 assert.equal(dirMeta.revision,currentBatch.revision);
 assert.deepEqual(json(JSON.parse(offline.match(/^const LIBRARY_SEED=(.+);$/m)[1])),currentBatch);
 run(fixtureScripts(offline));
 document.querySelector=()=>({value:'0'});
 run(`let saved;download=(name,text)=>{saved={name,text}};
 newRecord('PRIVATE_NAME',rawCases.B+'\\n护生：PRIVATE_QUESTION\\n患者：补充说明',true);
 cur().manual.tech={status:'review',turn:28,note:'PRIVATE_COMMENT'};
 saveLocal(true);let full=JSON.parse(saved.text);let oldPrompt=S.patient(p());let oldStamp=stateStamp(wk());let unchanged=JSON.stringify(analysis());
 assert.equal(full.versions.caseVersion,'1.0.0');
 assert.throws(()=>validateCase(full));
 S.write(p(),'amount',{value:'模拟测试改动',when:'测试追问条件'});
 wk().custom.amount={name:'测试考点',ask:'测试问法'};
 const form={id:'copd',mode:'revise',version:'1.0.1',dx:def().dx,dept:def().dept,chief:p().chief,change:'回归测试'};
 const revision=makeTeachingCase(p(),wk().custom,form);
 const fresh=makeTeachingCase(p(),wk().custom,{...form,mode:'new',dept:'回归测试科室',id:'test-variant',version:'1.0.0',dx:'独立病例'});
 assert.equal(revision.config.custom.amount.ask,'测试问法');
 assert(!/PRIVATE_|sessions|manual|PRIVATE_COMMENT/.test(JSON.stringify(revision)));
 assert.throws(()=>validateCase({...fresh,sessions:[]}));
 assert.throws(()=>validateCase({...fresh,refs:[['a','b','javascript:alert(1)']]}));
 assert.throws(()=>makeTeachingCase(p(),{}, {...form,version:'1.0.0'}));
 let newP=S.create('custom');S.write(newP,'H01.01',{exam:true,mode:'direct',value:'测试'});
 const standalone=makeTeachingCase(newP,{},{...form,mode:'new',id:'fresh-1',dept:'新建科室',dx:'自建测试',chief:'模拟主诉'});
 assert(S.patient(S.createFromTemplate(standalone.id,standalone.chiefs[0],standalone)).includes('模拟主诉'));
 loadPlan(full);
 assert.equal(S.patient(p()),oldPrompt);
 assert.equal(JSON.stringify(analysis()),unchanged);
 `);
 await click('catalogTools');assert(get('pop').innerHTML.includes('导入标准病例'));
 await click('newCaseFile');
 const form=json(run('form'));
 for(const [k,value] of Object.entries(form))get('release'+k[0].toUpperCase()+k.slice(1)).value=value;
 get('releaseConfirm').checked=false;
 await click('downloadCase');assert.match(get('releaseError').textContent,/确认/);
 get('releaseConfirm').checked=true;await click('downloadCase');
 assert.equal(run('saved.name'),'copd--1.0.1.json');assert(!run('saved.text').includes('PRIVATE_'));
 await click('previewExport');assert.match(get('pop').innerHTML,/修订 1 例/);await click('close');
 assert.equal(run('S.templates.size'),45);
 const revision=json(run('revision')),fresh=json(run('fresh'));
 ctx.files=[new File([JSON.stringify(fresh)],'case.json'),new File([run('JSON.stringify(full)')],'personal.json')];
 await run('previewCases(files)');assert.match(get('pop').innerHTML,/未导入任何病例/);
 assert.equal(run('S.templates.size'),45);
 ctx.files=[new File([JSON.stringify(revision)],'case.json'),new File([JSON.stringify(fresh)],'new.json')];
 await run('previewCases(files)');assert(get('pop').innerHTML.includes('确认导入病例'));
 await click('acceptLocalCases');
 run(`assert.equal(S.templates.size,46);assert.equal(N.ordered.length,44);
 assert.equal(def().version,'1.0.0');assert.equal(S.patient(p()),oldPrompt);
 assert.equal(JSON.stringify(analysis()),unchanged);assert.equal(cur().manual.tech.note,'PRIVATE_COMMENT');
 assert.equal(S.templates.get('copd').version,'1.0.1');assert.throws(()=>stageDefinitions([DEMO_TEMPLATE]));
 assert.throws(()=>stageDefinitions([{...revision,dx:'版本冲突'}]));
 `);
 await click('setup','copd');await click('adopt','copd');
 run(`assert.equal(def().version,'1.0.1');assert.equal(wk().sessions.length,0);assert(S.patient(p()).includes('模拟测试改动'));
 assert.equal(wk().custom.amount.name,'测试考点');
 let hold=stateStamp(wk());clearLocalCases();assert.equal(stateStamp(wk()),hold);assert.equal(S.templates.size,45);
 assert.equal(def().version,'1.0.1');loadPlan(full);assert.equal(JSON.stringify(analysis()),unchanged);
 assert.throws(()=>loadPlan({...full,versions:{...full.versions,rules:'other'}}));`);
 fs.cpSync(path.join(project,'work'),path.join(directory,'work'),{recursive:true});
 fs.copyFileSync(path.join(project,'build.py'),path.join(directory,'build.py'));
 fs.mkdirSync(path.join(directory,'cases'));
 const reference=JSON.parse(read('tests/fixtures/v22-cases.json'));
 write(reference[0]);write(reference[1]);
 const batch1=rebuild();
 const html=fs.readFileSync(path.join(directory,'dist/index.html'),'utf8');
 write(revision);write(fresh);
 const batch2=rebuild();
 assert.equal(batch2.cases.length,3);assert.notEqual(batch1.revision,batch2.revision);
 assert.equal(batch2.cases[0].version,'1.0.1');
 const newer=fs.readFileSync(path.join(directory,'dist/index.html'),'utf8');
 const snapshot=/<script type="application\/json" id="releaseCatalog">([\s\S]+?)<\/script>/;
 assert.deepEqual(JSON.parse(html.match(snapshot)[1]),batch1);
 assert.deepEqual(JSON.parse(newer.match(snapshot)[1]),batch2);
 assert.equal(html.replace(snapshot,''),newer.replace(snapshot,''),'only the public snapshot changes, never the application code');
 write({...revision,version:'1.0.10'});write({...revision,version:'1.0.2'});
 fs.unlinkSync(path.join(directory,'cases','asthma--1.0.0.json'));
 const batch3=rebuild();assert.equal(batch3.cases.length,2);assert.equal(batch3.cases[0].version,'1.0.10');
 write({...revision,version:'1.0.11',raw:'should fail'});rebuild(false);
 // Serve the exact built JS as if under a GitHub project subpath.
 const web=makeHarness(),req=[];let active=batch1,down=false;
 web.ctx.location=new URL('https://example.test/aisp/demo/detail/');
 for(const slug of ['cases','evaluate','demo','demo/detail','build/checklist','evaluate/charts']){
  assert(read('dist/'+slug+'/index.html')===read('dist/index.html'),'missing or stale entry for '+slug)
 }
 web.ctx.window.setInterval=(fn,period)=>{assert.equal(period,120000);web.ctx.poll=fn;return 1};
 web.ctx.fetch=async(input,opt)=>{
  assert.equal(opt.credentials,'omit');assert.equal(opt.mode,'same-origin');assert.equal(opt.cache,'no-store');
  assert(!opt.body);assert(!opt.method||opt.method==='GET');
  req.push(String(input));
  if(down)throw Error('network offline');
  if(input==='/aisp/data/index.json')return Response.json({schema:'aisp-index/1',revision:active.revision,count:active.cases.length});
  assert.equal(input,'/aisp/data/catalog.'+active.revision+'.json');return Response.json(active);
 };
 await web.run(onlineScript);
 assert.match(web.get('app').innerHTML,/data-a="nav"\s+data-v="cases"/);
 assert.doesNotMatch(web.get('app').innerHTML,/data-a="setup"/);
 await web.click('nav','cases');
 assert.equal(req.length,2);assert.match(web.get('app').innerHTML,/2 个病例/);
 assert.equal(web.ctx.poll,undefined,'shared directory only on open or explicit check');
 await web.click('catalogTools');
 await web.click('checkCatalog');assert.equal(req.length,3);
 active=batch2;
 await web.click('checkCatalog');assert.match(web.get('pop').innerHTML,/新增 1 例 · 修订 1 例/);
 await web.click('acceptCatalog');assert.match(web.get('app').innerHTML,/3 个病例/);
 assert.match(web.get('app').innerHTML,/模板 v1.0.0/);
 active=batch3;
 await web.click('checkCatalog');assert.match(web.get('pop').innerHTML,/下架 1 例/);
 await web.click('acceptCatalog');assert.match(web.get('app').innerHTML,/2 个病例/);
 down=true;await web.click('checkCatalog');
 assert.match(web.get('app').innerHTML,/2 个病例/);assert.match(web.get('libraryNotice').innerHTML,/检查失败/);
 assert(req.every(s=>/^\/aisp\/data\/(index|catalog\.[a-f0-9]+)\.json$/.test(s)));
 console.log('Library tests passed: export/import, privacy, multi-version updates, frozen plans, offline failure, addition and removal.');
}
catalogTest().catch(e=>{console.error(e.stack?.slice(-1500)||e);process.exitCode=1}).finally(()=>fs.rmSync(directory,{recursive:true,force:true}));
