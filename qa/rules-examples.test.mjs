import test from 'node:test';
import assert from 'node:assert/strict';
import {businessRuleExamples} from '../server/rules-business-examples.mjs';
import {businessRuleContent,businessRuleDefinitions} from '../server/rules-business-content.mjs';
import {listRules,ruleDetails} from '../server/rules-knowledge.mjs';

test('every business rule has two distinct complete illustrations while retaining its original first example',()=>{
 assert.deepEqual(Object.keys(businessRuleExamples).sort(),businessRuleDefinitions.map(entry=>entry.key).sort());
 const listing=listRules({limit:100});assert.equal(listing.total,82);
 let count=0;
 for(const item of listing.items){
  const detail=ruleDetails(item.id),original=businessRuleContent.find(entry=>entry.key===detail.key);
  assert.equal(detail.examples.length,2,detail.title);assert.equal(new Set(detail.examples).size,2);
  assert.equal(detail.example,detail.examples[0]);
  if(original.example)assert.equal(detail.examples[0],original.example,'preserve the existing reviewed example');
  for(const example of detail.examples){assert.ok(example.length>20);assert.match(example,/。$/);}
  count+=detail.examples.length;
 }
 assert.equal(count,164);
});

test('an illustration is searchable but cannot count as a confirmed verification scenario or maturity upgrade',()=>{
 const all=listRules({limit:100}).items.map(item=>ruleDetails(item.id));
 const safety=all.find(entry=>entry.key==='safety-stock');
 assert.equal(safety.maturity.level,'L1');assert.equal(safety.maturity.scenarios.length,0);assert.equal(safety.examples.length,2);
 assert.equal(all.find(entry=>entry.key==='algorithm-valid-start').maturity.level,'L1');
 assert.ok(listRules({q:'500kg建议'}).items.some(item=>item.id===all.find(e=>e.key==='source-reference-tables').id));
 assert.equal(all.filter(e=>e.key.startsWith('algorithm-')&&e.number<=20).length,8);
});
