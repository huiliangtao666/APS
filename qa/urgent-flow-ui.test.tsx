import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToString} from 'react-dom/server';
import {UrgentOrders} from '../src/UrgentOrders';
import {UrgentQueue} from '../src/UrgentQueue';
import {EquipmentSchedule} from '../src/EquipmentSchedule';
const run={id:'BASE',version:10,status:'partial',selection:{startDay:1,endDay:4,currentDay:1},result:{timeUnit:'day',dayZero:'2026-10-31',verification:{status:'pass'},tasks:[{id:'T',orderId:'N',label:'工序',machine:'EQ',start:1,end:1.2,quantity:12}],demandResults:[{id:'N',quantity:12}],allocations:[{need:'N',materialId:'RM',supplyId:'stock',quantity:5,feedDay:1}]}};
const api=async()=>{throw Error('SSR should not request');};
test('all flow sections and baseline task rows render inline with no old tabs or modal actions',()=>{
 const html=renderToString(<UrgentOrders api={api} datasetId="DS" run={run} canWrite canExport={false} onRun={()=>{}} onRefresh={async()=>{}} parameterRevision={0} version={10}/>).replace(/<!--.*?-->/g,'');
 for(const s of ['确认当前生产计划任务','导入插单','本次任务清单','选择策略并执行插单排程','执行事实 T','已完成量 N','需求Excel（按字段抬头映射）'])assert.ok(html.includes(s),s);
 for(const s of ['建立计划上下文</button>','插单提交</button>','插单工作页面','策略与影响','批次追溯','role="dialog"'])assert.ok(!html.includes(s),s);
 assert.match(html,/<option value="not_started" selected="">未开工/);assert.match(html,/aria-label="已完成量 N"[^>]*value="0"/);assert.match(html,/空白交付量 0 项/);assert.match(html,/空白耗料\/锁定量 0 项/);assert.match(html,/完成比例/);assert.match(html,/实际已消耗物料/);assert.match(html,/实际已完成物料/);
});
test('ordinary and insertion result views both default to demand delivery',()=>{
 const normal=renderToString(<EquipmentSchedule run={run} api={api} canExport={false}/>),urgent=renderToString(<EquipmentSchedule run={run} api={api} canExport={false} initialView="E2"/>);
 assert.match(normal,/<button aria-pressed="true">需求交付<\/button>/);assert.match(urgent,/<button aria-pressed="true">需求交付<\/button>/);for(const s of ['设备甘特','需求交付','设备负荷','人员工装','物料风险','任务明细'])assert.ok(urgent.includes(s));
});

test('insertion demand dates remain calendar days even on a minute baseline',()=>{
 const html=renderToString(<UrgentQueue rows={[{id:'U',type:'插单',taskId:'待排',demandId:'U',quantity:6,status:'not_started',date:1}]} base={{result:{timeUnit:'minute',dayZero:'2026-10-31',minuteOrigin:'2026-10-31T00:00:00+08:00'}}} protectedCount={0}/>);assert.match(html,/2026-11-01/);assert.doesNotMatch(html,/2026-10-31T00:01/);
});
