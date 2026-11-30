import test from 'node:test';import assert from 'node:assert/strict';
import {dayBaseline,daySelection} from './urgent-day-fixture.mjs';import {capacityFixture,capacityIdentity} from './capacity-analysis-fixture.mjs';
import {scheduleCapacityOptions,applyScheduleCapacity} from '../server/schedule-capacity-input.mjs';import {dayScenarioInput} from '../server/scenario-compare-day.mjs';import {scheduleCapacityAnalysis} from '../server/schedule-capacity-analysis.mjs';import {calculateWorkbook,verifyWorkbookPlan} from '../server/workbook-plan.mjs';import {hash} from '../server/workbook-model.mjs';
import {minuteCapacityTheory} from '../server/schedule-capacity-minute-theory.mjs';
test('native capacity changes are detached, cumulative and used by real day scheduling',()=>{
 const {d}=dayBaseline(),before=hash(d),options=scheduleCapacityOptions(d),crew=options.find(o=>o.field==='每班可用人数'),equipment=options.find(o=>o.field==='标准日产能千克'),tool=options.find(o=>o.kind==='add'&&o.field==='新增同型实体工装');assert.ok(crew&&equipment&&tool);
 const patches=[{id:crew.id,before:crew.value,after:crew.value+2},{id:equipment.id,before:equipment.value,after:equipment.value*2},{id:tool.id,before:0,after:2}],input=dayScenarioInput(d,[{id:'TEST-CAP',type:'capacity',object:'RUN',source:'test native capacity',patches}],daySelection,1);
 assert.equal(hash(d),before);assert.equal(input.tables['班组资源'].find(r=>r['班组编号']===crew.object)['每班可用人数'],String(crew.value+2));assert.equal(input.tables['设备与工装'].find(r=>r['资源编号']===equipment.object)['标准日产能千克'],String(equipment.value*2));
 const added=input.tables['设备与工装'].filter(r=>r._simulationSource===tool.object);assert.equal(added.length,2);assert.equal(new Set(added.map(r=>r['资源编号'])).size,2);assert.ok(Object.values(input.mapping.tool_pools).some(ids=>added.every(r=>ids.includes(r['资源编号']))));
 const run=calculateWorkbook(input,daySelection);assert.equal(verifyWorkbookPlan(input,run).status,'pass');assert.equal(input.scenarioConditions.changes[0].parameterChanges.length,3);
});
test('stale values, duplicates, unsupported fields and imaginary entities are rejected',()=>{
 const {d}=dayBaseline(),o=scheduleCapacityOptions(d).find(o=>o.field==='每班可用人数'),patch={id:o.id,before:o.value,after:o.value+1},apply=patches=>applyScheduleCapacity(d,{id:'C',source:'test',patches},daySelection);
 assert.throws(()=>apply([{...patch,before:999}]),/不一致/);assert.throws(()=>apply([patch,patch]),/重复/);assert.throws(()=>apply([{id:'sql',before:0,after:1}]),/不存在/);assert.throws(()=>apply([{...patch,after:-1}]),/须≥/);assert.throws(()=>apply([{...patch,after:1.5}]),/整数/);
 const add=scheduleCapacityOptions(d).find(o=>o.kind==='add');assert.throws(()=>apply([{id:add.id,before:0,after:21}]),/1至20/);assert.equal(hash(d),hash(dayBaseline().d));
});
test('actual resource days use frozen tasks, natural interval unions and known WIP',()=>{
 const d=capacityFixture(),identity=capacityIdentity(d),run={id:'READ',selection:{startDay:1,endDay:4,currentDay:1},result:{timeUnit:'day',tasks:[{id:'T1',machine:'E1',crew:'C',people:1,tools:['TL'],routeStepId:'RT0',start:1,end:2,quantity:50,orderId:'D',productId:'A'}],demandResults:[],findings:[]}},before=hash(d);
 const r=scheduleCapacityAnalysis({input:d,identity,run},{day:1});assert.equal(r.days.length,3);assert.equal(r.resources.find(r=>r.id==='E1').used,1440);assert.equal(r.resources.find(r=>r.id==='E1').startedKg,50);assert.equal(r.resources.find(r=>r.id==='C').used,1);assert.equal(r.resources.find(r=>r.id==='TL').used,1);assert.ok(r.summary.pressure>=3);assert.equal(hash(d),before);assert.ok(r.suggestions.length);
 assert.throws(()=>scheduleCapacityAnalysis({input:d,identity,run},{day:4}),/窗口/);assert.throws(()=>scheduleCapacityAnalysis({input:d,identity,run:{...run,result:{...run.result,timeUnit:'hour'}}},{}),/时间单位/);
});
test('minute analysis uses shift minutes, known downtime, weight occupancy, labor events and tool releases',()=>{
 const d=capacityFixture(),identity=capacityIdentity(d),tables=d.tables;
 d.productionContract='workbook-minute-v2';
 d.parameterContext={effectiveDay:1,scope:'dataset'};
 d.effectiveParameters={values:[['第一班开始分钟',480],['第一班结束分钟',720]].map(([field,value])=>({object:'CAL',field,value,from:1,to:4}))};
 tables['生产班次']=[1,2].map(day=>({'开始分钟偏移':day*1440+480,'结束分钟偏移':day*1440+720}));
 const [e1,e2]=tables['设备与工装'];
 e1['生产日历方式']='工厂班次';
 Object.assign(e2,{'资源占用方式':'重量共享','同时占位上限千克':'100'});
 tables['停机安排']=[['known',1950,1960,'2026.11.01 07:59'],['future',1960,1980,'2026.11.01 08:01']].map(([id,a,b,known])=>({'停机编号':id,'资源编号':'E1','开始分钟偏移':a,'结束分钟偏移':b,'信息可知时刻':known}));
 tables['每日需求']=[{'需求编号':'N1','最晚到货日':'1'},{'需求编号':'N2','最晚到货日':'1'}];
 d.scenarioConditions={personnel:[{crew:'C',start:1920,end:1950,before:1,after:2}]};
 const first={id:'T1',machine:'E1',crew:'C',people:1,start:1920,end:1950,quantity:20,routeStepId:'RT0',tools:['TL'],toolEndMinute:2900,laborIntervals:[{start:1920,end:1950}]};
 const second={...first,id:'T2',machine:'E2',quantity:40,tools:[],toolEndMinute:1950,routeStepId:'RT1'};
 const run={selection:{startDay:1,endDay:3,currentDay:1,currentMinute:1920},result:{timeUnit:'minute',tasks:[first,second,{...second,id:'T3',quantity:50,people:0,laborIntervals:[]}],demandResults:[{id:'N1',status:'scheduled',quantity:20,lateDays:1,arrivalDay:2},{id:'N2',status:'unplanned',quantity:50}],findings:[{need:'N2',code:'FINITE_CAPACITY',routeStepId:'RT0',message:'测试最大等待',evidence:{blockers:['wait']}}]}};
 const before=hash({d,run}),r=scheduleCapacityAnalysis({input:d,identity,run},{day:1}),get=id=>r.resources.find(x=>x.id===id);
 assert.equal(r.timeUnit,'minute');assert.deepEqual(r.days.map(x=>x.taskCount),[3,0]);assert.equal(r.theoretical,null);
 assert.deepEqual([get('E1').used,get('E1').available,get('E1').stopped,get('E1').dailyKg],[30,230,10,50]);
 assert.deepEqual([get('E2').used,get('E2').available,get('E2').load],[90,100,1.8]);
 assert.deepEqual([get('C').used,get('C').available,get('C').overload],[2,2,false]);
 assert.deepEqual(r.bottlenecks.constraints.map(x=>[x.id,x.count]),[['wait',1]]);
 assert.deepEqual(r.bottlenecks.lateness.map(x=>[x.days,x.count]),[[1,1]]);
 assert.equal(r.summary.late,1);assert.equal(r.summary.unplanned,1);assert.equal(r.demands[0].lateDays,1);
 const next=scheduleCapacityAnalysis({input:d,identity,run},{day:2});
 assert.equal(next.resources.find(x=>x.id==='TL').toolMinutes,20);
 assert.equal(next.resources.find(x=>x.id==='E1').used,0);
 assert.equal(hash({d,run}),before);
});
test('minute mix upper bounds use equipment minutes, labor participation and delayed tool release',()=>{
 const d=capacityFixture(),route=d.tables['工艺路线'][0],equipment=d.tables['设备与工装'][0];
 d.tables['工艺路线']=[route];
 Object.assign(equipment,{'标准日产能千克':100000,'生产日历方式':'工厂班次'});
 Object.assign(route,{'工时模型':'固定连续历时','基准加工分钟':30,'最短工艺分钟':30,'固定准备分钟':0,'人员参与方式':'首尾参与','开始参与分钟':6,'结束参与分钟':4,'工装后延释放分钟':20});
 const shifts=(_crew,day)=>day===1?[{start:1920,end:2160}]:[];
 const actual={stops:[{resource:'E1',start:1920,end:1930}]},weights=[{id:'A',share:1}];
 const r=minuteCapacityTheory(d,actual,shifts,1,'2026-11-01',weights,true);
 assert.deepEqual(r.byKind,{equipment:766.666,tools:2880,crew:2400});
 assert.equal(r.total,766.666);
 assert.equal(r.bottlenecks[0].id,'equipment:G1');
 assert.equal(r.constraints.find(x=>x.kind==='tools').terms[0].releaseMinutes,20);
 assert.equal(minuteCapacityTheory(d,actual,shifts,2,'2026-11-02',weights,false).total,0);
});
test('actual demand KPIs require both complete quantity and a qualified arrival date',()=>{
 const {d,result}=dayBaseline(),run={id:'KPI',selection:daySelection,result:structuredClone(result)},identity={datasetId:d.id,version:d.version,scope:'dataset',dayZero:'2026-10-31',fingerprint:'unit'};
 run.result.demandResults[0].status='scheduled';run.result.demandResults[0].unplannedQuantity=0;run.result.demandResults[0].arrivalDay=43;
 const r=scheduleCapacityAnalysis({input:d,identity,run},{});assert.equal(r.demands[0].status,'late');assert.ok(r.summary.late>=1);assert.equal(r.summary.total,r.summary.onTime+r.summary.late+r.summary.unplanned+r.summary.unknown);
});

test('calendar opening and shifts are applied together through native contracts',()=>{
 const {d}=dayBaseline(),options=scheduleCapacityOptions(d),open=options.find(o=>o.field==='是否开工'&&o.object==='1'),shift=options.find(o=>o.field==='生产班次数'&&o.object==='1');assert.ok(open&&shift);
 const closed=applyScheduleCapacity(d,{id:'CLOSE',source:'test closed',patches:[{id:open.id,before:open.value,after:0}]},daySelection).input;assert.equal(closed.tables['工厂日历'][0]['生产班次数'],'0');
 const again=scheduleCapacityOptions(closed).find(o=>o.id===open.id),newShift=scheduleCapacityOptions(closed).find(o=>o.id===shift.id);const opened=applyScheduleCapacity(closed,{id:'OPEN',source:'test open',patches:[{id:again.id,before:0,after:1},{id:newShift.id,before:newShift.value,after:3}]},daySelection).input;assert.equal(opened.tables['工厂日历'][0]['生产班次数'],'3');
});
test('daily analysis resolves future parameter boundaries and preserves disjoint validity periods',()=>{
 const {d,result}=dayBaseline(),o=scheduleCapacityOptions(d).find(o=>o.field==='标准日产能千克'),newValue=o.value*2;
 const applied=applyScheduleCapacity(d,{id:'MID',source:'day 2 only',patches:[{id:o.id,before:o.value,after:newValue}]},{startDay:2,endDay:3}).input;
 const v={input:applied,identity:{scope:'dataset',dayZero:'2026-10-31'},run:{id:'PERIODS',selection:daySelection,result}};
 const first=scheduleCapacityAnalysis(v,{day:1}),second=scheduleCapacityAnalysis(v,{day:2}),last=scheduleCapacityAnalysis(v,{day:3});
 assert.equal(first.resources.find(r=>r.id===o.object).parameters.标准日产能千克,o.value);assert.equal(second.resources.find(r=>r.id===o.object).parameters.标准日产能千克,newValue);assert.equal(last.resources.find(r=>r.id===o.object).parameters.标准日产能千克,o.value);
 const tail=applyScheduleCapacity(applied,{id:'LAST',source:'day 3 only',patches:[{id:o.id,before:newValue,after:newValue*2}]},{startDay:3,endDay:4}).input;
 assert.ok(tail.tables['配置参数'].some(p=>p.参数名称===o.field&&p.生效日==='2'&&p.失效日==='3'));
});
test('resources supplied by the frozen mapping remain visible with their real source',()=>{
 const d=capacityFixture();d.mapping.resources=[{id:'MAPPED',kind:'设备',group:'G1',units:1,batch_kg:100,daily_kg:100}];
 const run={selection:{startDay:1,endDay:2,currentDay:1},result:{timeUnit:'day',tasks:[{id:'T',machine:'MAPPED',crew:'C',people:1,tools:['TL'],start:1,end:2,quantity:50}],demandResults:[]}};
 const result=scheduleCapacityAnalysis({input:d,identity:capacityIdentity(d),run},{}),r=result.resources.find(r=>r.id==='MAPPED');assert.equal(r.used,1440);assert.equal(r.sources[0].table,'资源映射');assert.equal(r.parameterSources.生产班次数[0].table,'工厂日历');
});

test('formal publication journals the effective old value before replacing an online period',()=>{
 const {d}=dayBaseline(),o=scheduleCapacityOptions(d).find(o=>o.field==='每班可用人数');const one=applyScheduleCapacity(d,{id:'JOURNAL-1',source:'first',patches:[{id:o.id,before:o.value,after:o.value+2}]},daySelection).input;
 const two=applyScheduleCapacity(one,{id:'JOURNAL-2',source:'second',patches:[{id:o.id,before:o.value+2,after:o.value+4}]},daySelection,{actor:'REAL-EDITOR'}).input,record=two.parameterChangeLog.at(-1);assert.equal(record.actor,'REAL-EDITOR');assert.equal(Number(record.before.参数值),o.value+2);assert.equal(Number(record.after.参数值),o.value+4);
});

function chartFixture(){
 const d=capacityFixture();for(const r of d.tables['工艺路线'])r['每批工装套数']='0';
 const identity=capacityIdentity(d),run={id:'CHART',selection:{startDay:1,endDay:4,currentDay:1},result:{timeUnit:'day',tasks:[{id:'T',machine:'E1',crew:'C',people:0,tools:[],start:1,end:2,quantity:10}],demandResults:[{id:'D',productId:'A',quantity:100,status:'scheduled',unplannedQuantity:0,arrivalDay:2}]}};
 return {d,identity,run};
}
test('daily bars use each date calendar, preserve real zeros and match selected joint capacity',()=>{
 const {d,identity,run}=chartFixture(),closed=d.tables['工厂日历'][1];closed['生产班次数']='0';closed['日产能分子']='0';
 const before=hash(d),a=scheduleCapacityAnalysis({input:d,identity,run},{day:1});
 assert.equal(a.days[0].capacityKg,a.theoretical.selected.total);assert.ok(a.days[0].capacityKg>0);assert.equal(a.days[1].capacityKg,0);assert.equal(a.days[1].pressure,0);assert.ok(a.days[2].capacityKg>0);assert.equal(hash(d),before);
 const second=scheduleCapacityAnalysis({input:d,identity,run},{day:2});assert.equal(second.theoretical.selected.total,0);assert.deepEqual(second.days.map(d=>d.capacityKg),a.days.map(d=>d.capacityKg));
});
test('theoretical crew bottleneck ranks before occupied equipment even with no crew pressure',()=>{
 const {d,identity,run}=chartFixture();d.tables['班组资源'][0]['周日班次数']='1';const a=scheduleCapacityAnalysis({input:d,identity,run},{day:1});
 assert.ok(a.theoretical.selected.bottlenecks.some(b=>b.kind==='crew'));assert.equal(a.resources.find(r=>r.id==='C').load,0);
 assert.match(a.suggestions[0].label,/增配.*班组/);assert.equal(a.suggestions[0].patch.id,'CP119|C|每班可用人数');
 assert.ok(a.suggestions.find(s=>s.patch.id==='CP131|C|周日班次数'));assert.ok(a.suggestions.find(s=>s.label.includes('处理效率')));assert.ok(a.suggestions.find(s=>s.patch.id==='add|E1'),'keep equipment suggestions');
 const draft=structuredClone(d);draft.tables['班组资源'][0]['每班可用人数']='3';const b=scheduleCapacityAnalysis({input:draft,identity,run},{day:1});assert.ok(b.days[0].capacityKg>a.days[0].capacityKg,'candidate capacity bars change even if occupied equipment pressure is unchanged');assert.equal(b.days[0].pressure,a.days[0].pressure);
});
test('missing capacity data is explicit per day and never fabricated as zero',()=>{
 const {d,identity,run}=chartFixture();d.tables['设备与工装'][0]['标准日产能千克']='';const a=scheduleCapacityAnalysis({input:d,identity,run},{});
 assert.ok(a.days.every(d=>d.capacityKg===null&&d.capacityError));assert.equal(a.theoretical,null);
});
test('windows longer than the 31-day capacity request limit retain all dates',()=>{
 const {d,identity,run}=chartFixture();run.selection.endDay=44;const a=scheduleCapacityAnalysis({input:d,identity,run},{day:1});assert.equal(a.days.length,43);assert.ok(a.days[0].capacityKg>0);assert.equal(a.days.at(-1).day,43);assert.equal(a.days.at(-1).capacityKg,null);assert.match(a.days.at(-1).capacityError,/日历/);
});
