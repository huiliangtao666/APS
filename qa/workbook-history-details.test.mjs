import test from 'node:test';
import assert from 'node:assert/strict';
import {hash} from '../server/workbook-model.mjs';
import {workbookHistoryDetails,historyUserId} from '../server/workbook-history-details.mjs';
import {appendWorkbookPlanVersion} from '../server/workbook-candidate.mjs';

const task=(id,start=1)=>({id,orderId:'A',productId:'P',routeStepId:'R',operation:'烹煮',machine:'M',crew:'C',quantity:10,start,end:start+1,tools:[]});
const run=result=>({datasetId:'D',version:1,result,resultHash:hash(result)});
test('history reconstructs coverage, arrivals and operation assignments from the selected frozen pair',()=>{
 const before=run({timeUnit:'day',dayZero:'2026-10-31',tasks:[task('generated-old')],demandResults:[{id:'A',productId:'P',status:'scheduled',arrivalDay:2,lateDays:1},{id:'B',status:'unplanned',lateDays:0}]}),
  after=run({timeUnit:'day',dayZero:'2026-10-31',tasks:[task('generated-new',2)],demandResults:[{id:'A',productId:'P',status:'scheduled',arrivalDay:3,lateDays:2},{id:'B',status:'scheduled',arrivalDay:4,lateDays:0}]});
 const result=workbookHistoryDetails(before,after,{before:{scheduled:1,late:1},after:{scheduled:2,late:1}},{affectedDemands:[{id:'A',status:'scheduled',arrivalChanged:true,assignmentsChanged:true}]});
 assert.equal(result.available,true);assert.deepEqual(result.after,{scheduled:2,late:1});
 const a=result.demands[0],b=result.demands[1];assert.equal(a.affected,true);assert.equal(a.before.arrival,'2026-11-02');assert.equal(a.after.arrival,'2026-11-03');
 assert.equal(a.beforeTasks[0].start,'2026-11-01');assert.equal(a.afterTasks[0].start,'2026-11-02');assert.equal(b.coverageChanged,true);assert.equal(b.affected,false);
 const same=structuredClone(before);same.result.tasks[0].id='new-generated-number';same.resultHash=hash(same.result);
 assert.equal(workbookHistoryDetails(before,same).demands[0].assignmentsChanged,false,'generated IDs are not business changes');
});
test('minute history uses its own origin and missing or corrupt history never becomes a guessed comparison',()=>{
 const result={timeUnit:'minute',dayZero:'2026-12-01',minuteOrigin:'2026-12-01T08:00:00+08:00',tasks:[{...task('T',17),startMinute:17,endMinute:77}],demandResults:[{id:'A',status:'scheduled',arrivalMinute:90,arrivalDay:0,lateDays:0}]},a=run(result),b=run(structuredClone(result));
 const comparison=workbookHistoryDetails(a,b);assert.equal(comparison.demands[0].beforeTasks[0].start,'2026-12-01 08:17');assert.equal(comparison.demands[0].before.arrival,'2026-12-01 09:30');
 assert.equal(workbookHistoryDetails(undefined,b).available,false);
 assert.equal(workbookHistoryDetails({...a,datasetId:'another'},b).available,false);
 assert.equal(workbookHistoryDetails({...a,resultHash:'corrupt'},b).available,false);
 assert.equal(workbookHistoryDetails(a,b,{before:{scheduled:900}}).available,false);
});
test('human identifiers come from stable audit subjects and adoption records the actual adopter',()=>{
 assert.equal(historyUserId('https://identity#huiliang.tao'),'huiliang.tao');assert.equal(historyUserId('admin'),'admin');assert.equal(historyUserId(undefined),undefined);
 const plan={id:'PLAN',headRunId:'PREVIOUS',batches:[],facts:{tasks:[],completed:{}},factsRevision:0,revision:1},r={id:'R',result:{timeUnit:'day',tasks:[],allocations:[],demandResults:[]}},input={};
 const version=appendWorkbookPlanVersion(plan,r,input,undefined,{actor:'https://identity#actual.adopter'});
 assert.equal(version.actor,'https://identity#actual.adopter');assert.equal(version.previousRunId,'PREVIOUS');
 assert.equal(appendWorkbookPlanVersion(plan,r,input,undefined,{actor:'https://identity#someone.else'}).actor,version.actor,'repeating adoption does not replace the original actor');
});
