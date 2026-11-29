import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {WorkflowRunSummary} from './WorkflowRunSummary';

const props={busy:false,canCancel:true,onOpen(){},onCancel(){},onLocate(){}};
const run={id:'SYN-SAVED-RUN',datasetId:'SYN',version:10,status:'partial',createdAt:'2026-11-10T07:56:00Z',selection:{startDay:1,endDay:4},result:{source:{datasetId:'SYN',version:10},dayZero:'2026-10-31',timeUnit:'day',conditions:{startDay:1,endDay:4},tasks:[{id:'SYN-HIDDEN-TASK'}],demandResults:[{id:'D1',status:'scheduled',quantity:6,unit:'千克',arrivalDay:2,latestArrivalDay:2},{id:'D2',status:'unplanned',quantity:4,unit:'千克'}],findings:[],shortages:[],verification:{status:'pass',issues:[]}}};
test('completed workflow step retains only metrics and a specific saved-version link',()=>{
 const html=renderToStaticMarkup(<WorkflowRunSummary {...props} run={run}/>);
 for(const label of ['排程结果汇总','需求 / 已排 / 未排','2 / 1 / 1 条','10 / 6 / 4 千克','有限占用任务 / 预计迟交需求','结果问题','查看排程结果 V10 SYN-SAVED-RUN','2026/11/10 15:56'])assert.ok(html.includes(label),label);
 for(const label of ['实际求解器','复制为新试算','导出排程计划','设备排程七视图','SYN-HIDDEN-TASK'])assert.ok(!html.includes(label),label);
});
test('queued, cancelling and failed runs keep their progress and cancellation permissions',()=>{
 const queued=renderToStaticMarkup(<WorkflowRunSummary {...props} canCancel={false} run={{...run,status:'queued',result:null}}/>);
 assert.ok(queued.includes('等待计算'));assert.match(queued,/<button disabled="">取消本次运行/);assert.ok(!queued.includes('排程结果汇总'));
 const cancelling=renderToStaticMarkup(<WorkflowRunSummary {...props} run={{...run,status:'cancelling',result:null}}/>);assert.match(cancelling,/<button disabled="">正在取消/);
 const failed=renderToStaticMarkup(<WorkflowRunSummary {...props} run={{...run,status:'failed',failure:'合成失败原因',result:null}}/>);assert.ok(failed.includes('合成失败原因'));assert.ok(!failed.includes('取消本次运行'));
});
test('plan revisions use their own label and mismatched frozen sources are rejected',()=>{
 const html=renderToStaticMarkup(<WorkflowRunSummary {...props} run={{...run,planRevision:{label:'V10 CR2'}}}/>);assert.ok(html.includes('查看排程结果 V10 CR2 SYN-SAVED-RUN'));
 const invalid=renderToStaticMarkup(<WorkflowRunSummary {...props} run={{...run,version:11}}/>);assert.ok(invalid.includes('冻结运行身份不一致'));assert.ok(!invalid.includes('排程结果汇总'));
});
