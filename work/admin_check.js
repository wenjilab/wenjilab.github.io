// Run the same case / checklist schema as the published app. Trusted code is
// loaded from this directory. Browser data is only ever passed into it as JSON.
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
const rows=JSON.parse(fs.readFileSync(0,'utf8'));
const code=['model.js','list_contract.js','contract.js'].map(n=>fs.readFileSync(path.join(__dirname,n),'utf8')).join('\n');
try{
 vm.runInNewContext("const LIBRARY_SEED={cases:[rows[0]]};\n"+code+'\ncheckedCases(rows)',{rows,URL},{timeout:4000});
}catch(error){
 process.stderr.write(String(error.message).slice(0,150));
 process.exitCode=1
}
