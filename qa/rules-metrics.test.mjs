import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {ruleMetrics,createRuleReferenceCounter} from '../server/rules-metrics.mjs';
import {createRulesLibrary} from '../server/rules-library.mjs';
import {baseRuleEntries} from '../server/rules-knowledge.mjs';

const id=key=>'B-'+createHash('sha256').update(key).digest('hex').slice(0,14);
function fixture(t){const dataDir=fs.mkdtempSync(path.join(os.tmpdir(),'aps-rule-metrics-'));t.after(()=>fs.rmSync(dataDir,{recursive:true,force:true}));return dataDir;}
test('reference counts deduplicate analysis and explicit associations, exclude confirmations and failed jobs, and refresh after edits',t=>{
 const dataDir=fixture(t),dir=path.join(dataDir,'aps-assistant');fs.mkdirSync(dir);
 const save=(name,value)=>fs.writeFileSync(path.join(dir,name+'.json'),JSON.stringify(value));
 const turn={id:'analysis-1',status:'completed',mode:'rule',reply:{ruleImpacts:[{ruleId:'A'}],ruleChanges:[{ruleId:'A',conflictsWith:['B']}]}};
 save('1',turn);save('duplicate',turn);save('confirm',{...turn,id:'confirm',mode:'apply'});save('failed',{...turn,id:'failed',status:'failed'});
 const count=createRuleReferenceCounter(dataDir);assert.equal(count('A'),1);assert.equal(count('B'),1);assert.equal(count('unknown'),0);
 save('2',{...turn,id:'analysis-2',mode:'plan'});assert.equal(count('A'),2);
 save('2',{...turn,id:'analysis-2',reply:{ruleImpacts:[{ruleId:'B'}]}});assert.equal(count('A'),1);assert.equal(count('B'),2);
 assert.equal(createRuleReferenceCounter()('A'),null);
 fs.writeFileSync(path.join(dir,'bad.json'),'{');assert.equal(count('A'),null,'unreadable history is unknown, never a fabricated zero');
 fs.unlinkSync(path.join(dir,'bad.json'));assert.equal(count('A'),1);
});
test('scenario and source metrics count distinct definitions, without calling them pass counts',()=>{
 assert.deepEqual(ruleMetrics({maturity:{scenarios:[{path:'qa/a',line:1},{path:'qa/a',line:1},{path:'qa/a',line:2}]},sources:[{path:'a'},{path:'a'},{path:'b'}]},4),{referenceCount:4,scenarioCount:2,sourceFileCount:2});
});
test('retired rules stay out of persisted overrides and snapshots, and surviving numbers do not shift',t=>{
 const dataDir=fixture(t),dir=path.join(dataDir,'rules-knowledge');fs.mkdirSync(dir);
 const template=baseRuleEntries.find(entry=>entry.number===84);
 const confirmed={...template,id:'B-'+'9'.repeat(14),key:'confirmed-example',number:85,title:'客户等级依次比较覆盖。',details:['客户等级依次比较覆盖，不混算不同等级。']};
 const retired={...template,id:id('assistant-dialogue'),key:'assistant-dialogue',number:82};
 const state={version:1,sequence:1,records:{[confirmed.id]:confirmed,[retired.id]:retired},commits:{},proposals:{}};
 const file=path.join(dir,'confirmed-changes.json');fs.writeFileSync(file,JSON.stringify(state));const before=fs.readFileSync(file,'utf8');
 const library=createRulesLibrary({dataDir}),all=library.listRules({limit:100});
 assert.equal(all.total,83);assert.equal(library.ruleDetails(confirmed.id).number,85);
 assert.ok(!all.items.some(entry=>[71,82].includes(entry.number)));assert.equal(library.snapshot().rules.length,83);
 assert.equal(library.ruleDetails(template.id).number,84);
 assert.throws(()=>library.ruleDetails(retired.id),error=>error.status===404);
 assert.equal(library.ruleDetails(template.id).metrics.referenceCount,0);
 assert.equal(fs.readFileSync(file,'utf8'),before,'catalog cleanup never rewrites historical approvals');
});
