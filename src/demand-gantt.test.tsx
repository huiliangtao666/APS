import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {EquipmentGantt,demandDelivery,loadDemandTimeline} from './EquipmentSchedule';
import type {QueryIdentity,QueryRecord} from './QueryReportsTypes';
const identity={fingerprint:'F',runId:'R',dayZero:'2026-10-31',minuteOrigin:'2026-10-31T00:00:00+08:00'} as QueryIdentity;
const row=(id:string,values:Record<string,unknown>={}):QueryRecord=>({id,values:{productId:'FG',productName:'测试成品',status:'scheduled',lateDays:0,arrivalDate:'2026-11-02',latestArrivalDate:'2026-11-02',taskCount:0,...values}});
const task=(id:string,orderId='DE')=>({id,orderId,productId:'SF',machine:'EQ',productionId:'B',label:'加工',quantity:55,start:1440,end:2880});
const props={demand:true,from:1,to:15,focusDay:null,density:'fit',color:'product',identity,analysisIdentity:identity,preferenceScope:'fixture',onDay:()=>{},onTask:()=>{},onResource:()=>{},api:async()=>({}),query:{view:'E2'},fingerprint:'Q'};
test('demand timeline renders product/demand/status before real tasks, date-only milestones and honest unplanned reasons',()=>{
 const html=renderToStaticMarkup(<EquipmentGantt {...props} rows={[{...row('DE',{taskCount:2}),tasks:[task('T1'),{...task('T2'),start:2160,end:3200}]},row('EMPTY',{status:'unplanned',arrivalDate:null,reason:'缺少原料'})]}/>);
 for(const text of ['日期需求交付甘特','测试成品','需求 DE，按期','任务 T1','任务 T2','最晚要求到货 2026-11-02','计划到货 2026-11-02','缺少原料','未排 · 查看说明'])assert.ok(html.includes(text),text);
 assert.equal((html.match(/class="equipment-task /g)||[]).length,2);
 const hour=renderToStaticMarkup(<EquipmentGantt {...props} focusDay={1} workingHours={{1:[{start:1920,end:2160},{start:2220,end:2460}]}} rows={[{...row('DE'),tasks:[{...task('IN'),start:2115,end:2230},{...task('OFF'),start:2170,end:2200}]}]}/>);
 assert.ok(hour.includes('小时需求交付甘特'));assert.ok(hour.includes('>08:00</span>'));assert.ok(hour.includes('>13:00</span>'));
 assert.ok(!hour.includes('>12:00</span>'));assert.ok(!hour.includes('任务 OFF'));assert.ok(hour.includes('任务 IN'));
 assert.ok(hour.includes('width:11.458333'));assert.ok(!hour.includes('class="demand-milestone'));
 const closed=renderToStaticMarkup(<EquipmentGantt {...props} focusDay={1} workingHours={{1:[]}} rows={[{...row('DE'),tasks:[task('T1')]}]}/>);
 assert.ok(closed.includes('当天无工厂工作时段'));assert.ok(!closed.includes('任务 T1'));
 const empty=renderToStaticMarkup(<EquipmentGantt {...props} rows={[row('STOCK')]}/>);assert.ok(empty.includes('无新增工序'));assert.ok(!empty.includes('class="equipment-task '));
});
test('delivery status never treats missing late-day or arrival evidence as on time',()=>{
 assert.equal(demandDelivery(row('x',{lateDays:null})),'已排·交付待核');
 assert.equal(demandDelivery(row('x',{arrivalDate:null})),'已排·交付待核');
 assert.equal(demandDelivery(row('x',{lateDays:2})),'迟到 2天');
 assert.equal(demandDelivery(row('x',{status:'unplanned',quantity:1000,scheduledQuantity:500,unplannedQuantity:500})),'部分已排');
});
test('demand columns follow the seven business fields, combine paired values and omit task counts',()=>{
 const r={...row('DE',{productId:'FG004',productName:'香辣炭烤肠',customerId:'C01',customer:'华东客户',quantity:1000,unit:'千克',earliestArrivalDate:'2026-11-01',latestArrivalDate:'2026-11-09',status:'unplanned',scheduledQuantity:500,unplannedQuantity:500,reason:'已安排500千克，剩余500千克未排。工序衔接受限。'}),tasks:[task('REAL')]};
 const html=renderToStaticMarkup(<EquipmentGantt {...props} rows={[r]}/>),headers=[...html.matchAll(/data-chart-field="([^"]+)" data-chart-header="true"/g)].map(m=>m[1]);
 assert.deepEqual(headers,['id','product','customerInfo','demandQuantity','demandDates','scheduleStatus','reason']);
 for(const text of ['成品编号/名称','客户编号/名称','需求日期','排程状态','说明','C01','华东客户','最早 2026-11-01','最晚 2026-11-09','部分已排','工序衔接受限','任务 REAL'])assert.ok(html.includes(text),text);
 assert.ok(html.includes('class="chart-field-lines"><span>FG004</span><span>香辣炭烤肠</span>'));
 assert.ok(!html.includes('真实任务数'));assert.ok(!html.includes('data-chart-field="unit"'));
});
test('complete timeline loader checks frozen identity, membership, progress, counts and cancellation',async()=>{
 let calls=0;const tasks=await loadDemandTimeline(async()=>({identity,queryFingerprint:'Q',tasks:[task('T'+calls++)],total:2,nextOffset:calls===1?1:null}),identity,{},'Q',['DE']);assert.equal(tasks?.length,2);
 const response={identity,queryFingerprint:'Q',tasks:[task('T')],total:1,nextOffset:null};
 await assert.rejects(loadDemandTimeline(async()=>({...response,identity:{...identity,runId:'OTHER'}}),identity,{},'Q',['DE']),/冻结身份/);
 await assert.rejects(loadDemandTimeline(async()=>({...response,tasks:[task('T','OTHER')]}),identity,{},'Q',['DE']),/关联异常/);
 await assert.rejects(loadDemandTimeline(async()=>({...response,total:2,nextOffset:0}),identity,{},'Q',['DE']),/分页未前进/);
 await assert.rejects(loadDemandTimeline(async()=>({...response,total:2}),identity,{},'Q',['DE']),/未完整加载/);
 assert.equal(await loadDemandTimeline(async()=>response,identity,{},'Q',['DE'],()=>false),undefined);
});
test('500-row demand timeline sends the logical page without serializing demand IDs',async()=>{
 const ids=Array.from({length:500},(_,index)=>'需求-长业务编号-'+index);
 const query={view:'E2',pageSize:500,offset:500,sort:'id',direction:'desc'};
 const result=await loadDemandTimeline(async path=>{
  assert.ok(path.length<1000);
  const url=new URL(path,'http://fixture');
  const input=JSON.parse(url.searchParams.get('request')!);
  assert.equal(input.orderIds,undefined);
  assert.deepEqual(input.query,query);
  return {identity,queryFingerprint:'Q',tasks:[task('T',ids[499])],total:1,nextOffset:null};
 },identity,query,'Q',ids);
 assert.deepEqual(result,[task('T',ids[499])]);
});
