// Resolve once, before history changes. Nested URLs always use the same
// public catalog, including when Pages hosts a project under a prefix.
const siteRoot=(()=>{
 const path=location.pathname.replace(/(?:\/index\.html|\/)$/,'');
 const slug=[...pageViews().keys()].sort((a,b)=>b.length-a.length).find(s=>s&&path.endsWith('/'+s));
 return slug?path.slice(0,-slug.length):path+'/'
})();
// Pages reads only the public version marker and an immutable JSON catalog, never any user data.
async function getPublished(previous){
 async function read(path){
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  try{
   const r=await fetch(siteRoot+'data/'+path,{cache:'no-store',mode:'same-origin',credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:ctrl.signal});
   if(!r.ok)throw Error('目录请求失败（'+r.status+'）');
   return await r.json()
  }finally{clearTimeout(timer)}
 }
 const m=await read('index.json');
 if(m?.schema!=='aisp-index/1'||typeof m.revision!=='string'||!/^[0-9a-f]{16}$/.test(m.revision))throw Error('病例目录版本无效，请联系维护者。');
 if(previous===m.revision)return null;
 const batch=await read('catalog.'+m.revision+'.json');
 if(batch?.schema!=='aisp-library/1'||batch.revision!==m.revision||batch.cases?.length!==m.count)throw Error('目录正在更新，请稍后重试。');
 return batch
}
function startCatalog(){
 const app=document.getElementById('app');
 app.innerHTML='<section class="empty"><h2>问迹 · 正在读取共享病例库</h2><p>正在准备病例和问诊清单。</p></section>';
 return getPublished('').then(startWorkspace).catch(()=>{
  app.innerHTML='<section class="panel empty"><h2>问迹 · 暂时无法读取病例库</h2><p>请检查网络后重试。如果是直接双击打开工程，请改用根目录的 offline.html。</p><button id="retryCatalog" class="btn primary">重新读取</button></section>';
  document.getElementById('retryCatalog').onclick=()=>location.reload();
 })
}
