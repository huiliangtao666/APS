import test from 'node:test';import assert from 'node:assert/strict';import {renderToStaticMarkup} from 'react-dom/server';
import {confirmReplenishment,ReplenishmentPlanActions} from './ReplenishmentPlanActions';
test('confirmation sends the reviewed source plan and latest expected version; foreign plan makes no request',async()=>{
 const calls:any[]=[],api=async(path:string,body?:object)=>{calls.push({path,body});return {version:11};},review={runId:'RUN',datasetId:'D',version:10,currentDay:1,plans:[{id:'PLAN',status:'submitted_pending_confirmation'}]};
 assert.equal((await confirmReplenishment(api,review,'PLAN')).version,11);assert.equal(calls[0].path,'/workbooks/datasets/D/draft');assert.deepEqual(calls[0].body,{expectedVersion:10,sourceRun:'RUN',suggestionId:'PLAN',action:'confirm-replenishment',currentDay:1,reason:'确认排程已提交补料计划 PLAN'});
 await assert.rejects(confirmReplenishment(api,review,'OTHER'),/不属于当前运行/);assert.equal(calls.length,1);
});
test('review explains the confirmation effect and does not represent it as physical stock or an external PO',()=>{
 const html=renderToStaticMarkup(<ReplenishmentPlanActions api={async()=>({})} runId="R" ids={['P']} canWrite={false}/>);
 assert.ok(html.includes('补料计划确认'));assert.ok(html.includes('不对外下单'));assert.ok(html.includes('不改写库存实绩'));assert.ok(!html.includes('<button'));
});
