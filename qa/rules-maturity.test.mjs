import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {ruleMaturity} from '../server/rules-maturity.generated.mjs';
import {businessRuleContent} from '../server/rules-business-content.mjs';
import {listRules,ruleDetails} from '../server/rules-knowledge.mjs';
import {ruleInventory} from '../server/rules-inventory.generated.mjs';

test('every rule has provisional maturity matching its detail without changing numbering or sources',()=>{
 const all=listRules({limit:100});assert.equal(all.total,businessRuleContent.length);assert.equal(all.snapshot.sourceEntryCount,ruleInventory.entries.length);
 assert.deepEqual(Object.keys(ruleMaturity.assessments).sort(),businessRuleContent.map(e=>e.key).sort());
 for(const item of all.items){
  const detail=ruleDetails(item.id);assert.equal(item.maturity.level,detail.maturity.level);assert.equal(item.maturity.label,detail.maturity.label);
  assert.equal(item.maturity.provisional,true);assert.match(item.maturity.label,/候选/);
  assert.ok(detail.maturity.summary&&detail.maturity.gaps.length&&detail.maturity.nextStep);
  assert.match(detail.maturity.businessStatus,/不改变/);assert.match(detail.maturity.latestVerification,/未重跑/);assert.equal(detail.maturity.framework.slide,5);
 }
 const algorithms=all.items.map(e=>ruleDetails(e.id)).filter(e=>e.key.startsWith('algorithm-'));
 assert.equal(algorithms.length,8);assert.ok(algorithms.every(e=>e.number<=20));
});

test('existing code and examples cannot promote missing scenarios or manufacture L3 approval',()=>{
 const {assessments}=ruleMaturity;
 assert.equal(assessments['algorithm-valid-start'].level,'L1');assert.equal(assessments['algorithm-valid-start'].scenarios.length,0);
 assert.equal(assessments['safety-stock'].level,'L1');assert.equal(assessments['bom-version'].level,'L2');
 assert.match(assessments['safety-stock'].latestVerification,/尚未关联/);
 assert.match(assessments['bom-version'].latestVerification,/所列证据/);
 assert.ok(Object.values(assessments).every(e=>e.provisional&&e.confirmation==='待业务确认'&&e.level!=='L3'));
 assert.equal(ruleMaturity.counts.L3,0);
 for(const assessment of Object.values(assessments)){
  assert.equal(assessment.level==='L2',assessment.scenarios.length>0);
  for(const scenario of assessment.scenarios){assert.equal(scenario.evidenceType,'scenario-definition');assert.equal(scenario.executionStatus,'NOT_EXECUTED_THIS_REVIEW');}
 }
});

test('scenario citations resolve to real test declarations and immutable file hashes, not pass receipts',()=>{
 const files=new Map();
 for(const assessment of Object.values(ruleMaturity.assessments))for(const scenario of assessment.scenarios){
  assert.match(scenario.path,/^(qa|src\/lib)\//);assert.ok(!scenario.path.includes('..'));
  if(!files.has(scenario.path)){
   const raw=fs.readFileSync(new URL('../'+scenario.path,import.meta.url),'utf8');
   files.set(scenario.path,{raw,lines:raw.split('\n'),sha256:createHash('sha256').update(raw).digest('hex')});
  }
  const file=files.get(scenario.path);assert.equal(scenario.sha256,file.sha256);assert.match(file.lines[scenario.line-1],/\b(test|it|check)\s*\(/);
  assert.ok(file.raw.includes(scenario.title));assert.ok(scenario.scope.endsWith('。'));
  assert.ok(scenario.url.includes('/blob/'+ruleMaturity.sourceSha+'/'));assert.ok(scenario.url.endsWith(scenario.path+'#L'+scenario.line));
 }
 assert.ok(files.size>20);assert.match(ruleMaturity.framework.sha256,/^[a-f\d]{64}$/);
});
