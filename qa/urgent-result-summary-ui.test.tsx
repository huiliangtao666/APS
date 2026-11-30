import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToString} from 'react-dom/server';
import {UrgentRunSummary} from '../src/UrgentRunSummary';
import {UrgentResultOverview,urgentMetricGroups} from '../src/UrgentResultOverview';
import {UrgentMetricContents} from '../src/UrgentMetricDialog';
import {buildUrgentResultSummary} from '../src/lib/urgent-result-summary.mjs';
const task={id:'ORIGINAL-1',orderId:'D',productId:'P',routeStepId:'R',start:1,end:2,quantity:10,machine:'EQ',crew:'C',people:1,tools:[]};
const run:any={id:'RUN',inputHash:'FROZEN',resultHash:'RESULT',result:{timeUnit:'day',tasks:[task],urgentOrder:{unlockedTaskIds:[]}}};
const impact:any={runId:'RUN',inputHash:'FROZEN',baseRunId:'BASE',batchIds:['B'],tabs:{urgent:[{demandId:'U1',quantity:10,unit:'千克',completedQuantity:0,scheduledQuantity:10,unplannedQuantity:0,lateDays:2},{demandId:'U2',quantity:10,unit:'千克',completedQuantity:0,scheduledQuantity:0,unplannedQuantity:10,lateDays:null}],orders:[],changes:[]},adjustments:{reminders:{count:1,taskIds:['ORIGINAL-1'],records:[{taskId:'ORIGINAL-1',demandId:'D',before:task,after:[]}]},warnings:{count:0,taskIds:[],records:[]},lockSuggestions:[],adviceStatus:'no_locked_tasks'}};
const context={facts:{tasks:[{id:task.id,status:'not_started'}]},baselineTasks:[task],result:run.result};
impact.summary=buildUrgentResultSummary(impact,context);
const render=(x=impact,r=run)=>renderToString(<UrgentResultOverview run={r} impact={x}/>).replace(/<!--.*?-->/g,'');
test('four groups contain nine individually accessible metric buttons in requested order',()=>{
 const html=render();assert.equal((html.match(/<article/g)||[]).length,4);assert.equal((html.match(/data-metric=/g)||[]).length,9);assert.equal((html.match(/aria-haspopup="dialog"/g)||[]).length,9);
 const expected=['urgent-total','demand-total','urgent-planned','urgent-unplanned','original-planned','original-unplanned','adjusted-started','adjusted-locked','adjusted-unstarted'];let last=-1;for(const id of expected){const index=html.indexOf('data-metric="'+id+'"');assert.ok(index>last,id);last=index;}
 assert.match(html,/已排须同时满足全部数量与时间要求/);assert.match(html,/插单已排 0 笔/);assert.match(html,/插单未排 2 笔/);
});
test('summary contains no duplicate lists, hidden task details, native title tooltips or open dialog',()=>{
 const html=render();for(const label of ['插单处理清单','原需求影响清单','任务调整与锁定建议明细','ORIGINAL-1','role="dialog"','<details',' title='])assert.ok(!html.includes(label),label);
});
test('each popup has only corresponding records, overview, formula and frozen source identity',()=>{
 const metrics=impact.summary.metrics,items=urgentMetricGroups(metrics).flatMap(g=>g.items);
 for(const metric of items){const html=renderToString(<UrgentMetricContents metric={metric} metrics={metrics} run={run} impact={impact}/>);for(const text of ['计算逻辑','数据来源','对应清单','FROZEN','RESULT'])assert.ok(html.includes(text),metric.id+text);if(metric.id==='urgent-unplanned'){assert.ok(html.includes('U1'));assert.ok(html.includes('U2'));assert.ok(html.includes('预计迟交 2 天'));assert.ok(!html.includes('ORIGINAL-1'));}if(metric.id==='urgent-planned')assert.ok(html.includes('本指标无对应记录'));}
});
test('locked actual adjustment remains zero while verified suggestions are contained only in its popup',()=>{
 const x=structuredClone(impact);x.adjustments.lockSuggestions=[{taskIds:['LOCKED'],taskCount:1,verification:'pass',resultHash:'PROOF',tasks:[]}];x.summary=buildUrgentResultSummary(x,context);
 const groups=urgentMetricGroups(x.summary.metrics),metric=groups.flatMap(g=>g.items).find(m=>m.id==='adjusted-locked')!;assert.equal(metric.value,0);
 const html=renderToString(<UrgentMetricContents metric={metric} metrics={x.summary.metrics} run={run} impact={x}/>);assert.match(html,/仅试算/);assert.match(html,/LOCKED/);assert.match(html,/不会自动解锁/);assert.doesNotMatch(render(x),/LOCKED/);
});
test('mismatched or missing impact cannot display a previous run summary',()=>{
 assert.match(render({...impact,runId:'OTHER'}),/正在读取/);assert.match(render({...impact,inputHash:'OTHER'}),/正在读取/);assert.match(renderToString(<UrgentResultOverview run={run} impact={undefined}/>),/正在读取/);
});


test('step-five compact result retains insertion metrics and named version without seven views',()=>{
 const saved={...run,datasetId:'SYN',version:10,status:'completed',createdAt:'2026-11-10T07:56:00Z',result:{...run.result,source:{datasetId:'SYN',version:10}}};
 const html=renderToString(<UrgentRunSummary run={saved} impact={impact} busy={false} onOpenResult={()=>{}}/>).replace(/<!--.*?-->/g,'');
 assert.equal((html.match(/data-metric=/g)||[]).length,9);assert.ok(html.includes('查看排程结果 V10 RUN'));assert.ok(html.includes('2026/11/10 15:56'));
 for(const value of ['设备排程七视图','实际求解器','导出排程计划','原任务再排</'])assert.ok(!html.includes(value),value);
 const loading=renderToString(<UrgentRunSummary run={saved} impact={undefined} busy={false} onOpenResult={()=>{}}/>);assert.ok(loading.includes('查看排程结果 V10 RUN'));assert.ok(loading.includes('正在读取'));
 const busy=renderToString(<UrgentRunSummary run={saved} impact={impact} busy onOpenResult={()=>{}}/>);assert.match(busy,/<button class="workflow-result-version" disabled=""/);
 const invalid=renderToString(<UrgentRunSummary run={{...saved,version:11}} impact={impact} busy={false} onOpenResult={()=>{}}/>);assert.ok(invalid.includes('冻结运行身份不一致'));assert.ok(!invalid.includes('data-metric='));
});
