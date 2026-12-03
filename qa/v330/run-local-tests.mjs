// Preserves all v3.2.3 suites, then exercises isolated Radar modules.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const commands=[
 [process.execPath,'qa/v323/run-local-tests.mjs'],
 [process.execPath,'qa/v330/core-test.cjs'],[process.execPath,'qa/v330/economy-test.cjs'],[process.execPath,'qa/v330/geo-test.cjs'],
 [process.execPath,'qa/v330/location-test.mjs'],[process.execPath,'qa/v330/ui-test.mjs'],
 [process.execPath,'qa/v330/client-cache-test.mjs'],[process.execPath,'qa/v330/handoff-community-test.mjs'],
 ['python','qa/v330/importer-test.py']
];
fs.mkdirSync(path.join(root,'qa/v330/evidence'),{recursive:true});
const results=[];
for(const [i,command]of commands.entries()){
 const started=Date.now(),run=spawnSync(command[0],command.slice(1),{cwd:root,encoding:'utf8',timeout:180000,maxBuffer:8*1024*1024});
 const output=(run.stdout||'')+(run.stderr||''),evidence=`qa/v330/evidence/local-${i+1}.log`;
 fs.writeFileSync(path.join(root,evidence),output);
 results.push({command:command.join(' '),exitCode:run.status,passed:run.status===0,durationMs:Date.now()-started,evidence,outputSha256:createHash('sha256').update(output).digest('hex')});
 console.log((run.status===0?'PASS ':'FAIL ')+command.join(' '));if(run.status!==0)console.log(output.slice(-5000));
}
const report={classification:'automated-local-and-simulated-DOM-synthetic-only',timestampUTC:new Date().toISOString(),
 baselineLegacySuites:30,commands:results,allPassed:results.every(x=>x.passed),physicalGPS:false,externalGoogleOIDC:false,productionChanged:false};
report.sourceSha256=Object.fromEntries(fs.readdirSync(root).filter(n=>/\.(js|html|css)$/.test(n)).sort().map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(root,n))).digest('hex')]));
fs.writeFileSync(path.join(root,'qa/v330/local-summary.json'),JSON.stringify(report,null,2)+'\n');
process.exitCode=report.allPassed?0:1;
