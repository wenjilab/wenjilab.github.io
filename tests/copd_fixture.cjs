// Emit only the built-in synthetic teaching cases. Never reads user sessions.
const path=require('node:path'),assert=require('node:assert/strict');
const {makeHarness,readScripts}=require('./smoke.cjs');
const {run}=makeHarness();
run(readScripts(path.resolve(__dirname,'../offline.html')));
const data={};
for(const name of ['full','omit','vague']){
 const {items,turns}=run('WenjiAI').copd(name);
 assert.equal(turns.length,name==='omit'?37:42);
 assert.equal(items.length,26);
 data[name]={items,turns};
}
console.log(JSON.stringify(data));
