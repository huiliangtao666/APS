import {effectiveParameters} from './parameter-contract.mjs';
import {rows,hash} from './workbook-model.mjs';
import {equipmentActual} from './workbook-equipment.mjs';
import {unionMinutes,eventPeak,minuteShiftLookup} from './workbook-minute.mjs';
import {dayResourceCapacity,dayCrewCapacity,dayCrewPoints} from './scenario-compare-day.mjs';
import {capacityDayInput} from './capacity-analysis-model.mjs';
import {analyzeCapacity} from './capacity-analysis.mjs';
import {scheduleCapacityOptions} from './schedule-capacity-input.mjs';
import {scheduleCapacitySuggestions} from './schedule-capacity-suggestions.mjs';
import {minuteEquipmentLoad,minuteCrewLoad} from './schedule-capacity-minute.mjs';
import {optimizationBottlenecks} from './workbook-optimization-bottlenecks.mjs';
import {minuteCapacityTheory} from './schedule-capacity-minute-theory.mjs';
const finite=n=>typeof n==='number'&&Number.isFinite(n),ratio=(n,d)=>d>0?n/d:null;
const overlap=(o,a,b)=>o.start<b&&(o.toolEnd??o.end)>a;
const date=(v,n)=>new Date(Date.parse(v.identity.dayZero+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const append=(index,key,value)=>{const group=index.get(key);if(group)group.push(value);else index.set(key,[value]);};
function resourceDay(actual,d,day,shifts,starts){
 const start=day*1440,end=start+1440,all=actual.occ.filter(o=>overlap(o,start,end)),calendar=rows(d,'工厂日历').find(r=>Number(r['日序'])===day),routes=[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])],out=[];
 const byMachine=new Map(),byTool=new Map(),byCrew=new Map(),kgByMachine=new Map(),toolSourcesUnknown=all.some(o=>!o.toolsKnown);
 for(const o of all){
  if(o.end>start)append(byMachine,o.resource,o);
  append(byCrew,o.crew,o);
  for(const id of o.tools||[])append(byTool,id,o);
 }
 for(const t of starts)kgByMachine.set(t.machine,(kgByMachine.get(t.machine)||0)+t.quantity);
 const physical=[...rows(d,'设备与工装')],physicalIds=new Set(physical.map(r=>r['资源编号']));
 for(const r of d.mapping?.resources||[])if(!physicalIds.has(r.id)){
  physicalIds.add(r.id);
  physical.push({'资源编号':r.id,'资源名称':r.id,'资源类别':r.kind,'资源组编号':r.group,'可用数量':r.units,'标准日产能千克':r.daily_kg,'单次批量上限千克':r.batch_kg,'同时占位上限千克':r.occupancy_kg,_mapped:true});
 }
 for(const resource of physical){
  const id=resource['资源编号'],machine=resource['资源类别']==='设备',own=(machine?byMachine:byTool).get(id)||[],taskIds=[...new Set(own.map(o=>o.parentTaskId||o.taskId))],steps=new Set(own.map(o=>o.routeStepId));
  const ops=routes.filter(r=>machine?r['设备组编号']===resource['资源组编号']:steps.has(r['路线工序编号']));
  const common={id,kind:machine?'equipment':'tools',name:resource['资源名称']||id,taskIds,operations:[...new Set(ops.map(o=>o['工序名称']||o['路线工序编号']))],sources:[{table:resource._mapped?'资源映射':'设备与工装',object:id,row:resource._row??null}],wipCount:own.filter(o=>o.kind==='WIP物理保留').length};
  if(machine){
   const stops=actual.stops.filter(o=>o.resource===id),crews=rows(d,'班组资源').filter(c=>ops.some(o=>o['班组编号']===c['班组编号']));
   const startedKg=kgByMachine.get(id)??0;
   const parameterSources=Object.fromEntries(['生产班次数','日产能分母'].map(field=>[field,[{table:'工厂日历',object:String(day),row:calendar?._row??null}]]));
   if(shifts){
    out.push({...common,parameterSources,...minuteEquipmentLoad(resource,crews,calendar,day,shifts,own,stops,startedKg)});
    continue;
   }
   const stopped=unionMinutes(stops,start,end),used=unionMinutes(own,start,end),available=Number(resource['可用数量']??1)>0?Math.max(0,1440-stopped):0;
   const caps=crews.map(c=>dayResourceCapacity(d,resource,c,calendar,day).total),dailyKg=caps.length?Math.max(...caps):null,load=ratio(used,available),kgLoad=ratio(startedKg,dailyKg);
   out.push({...common,used,available,unit:'自然分钟',load:load===null?kgLoad:kgLoad===null?load:Math.max(load,kgLoad),occupancyLoad:load,startedKg,dailyKg,stopped,overload:used>available+1e-6||dailyKg!==null&&startedKg>dailyKg+1e-6,parameterSources,parameters:{标准日产能千克:Number(resource['标准日产能千克']),单次批量上限千克:Number(resource['单次批量上限千克']),生产班次数:Number(calendar?.['生产班次数']??calendar?.['日产能分子']),日产能分母:Number(calendar?.['日产能分母'])},explanation:'自然占用取任务、清洗及WIP的区间并集；可用自然分钟=1440−已知停机并集。投产千克只记开工日，按工厂/合格班组交集折算；多班组取可行上限，不相加。负荷取自然占用比例与日投产比例较大值。'});
  }else if(resource['资源类别']==='工装'){
   const spans=own.map(o=>({start:o.start,end:o.toolEnd??o.end})),unknown=toolSourcesUnknown,used=unknown?null:eventPeak(spans,start,end),available=Number(resource['可用数量']??1)>0?1:0;
   const minutes=shifts&&!unknown?unionMinutes(spans,start,end):null;
   const load=used===null?null:shifts?ratio(minutes,available*1440):ratio(used,available),overload=used!==null&&used>available;
   out.push({...common,used,available,unit:'实体套（峰值）',load,overload,...(shifts?{toolMinutes:minutes}:{}),parameters:{来源可用数量:Number(resource['可用数量']??1),实体编号数:1},explanation:unknown?'存在未明确实体工装的历史占用，本日峰值无法完整核定。':shifts?'按实体工装编号从占用开始算到释放时刻，包含在制。负荷采用占用分钟 / 全天自然分钟，同时检查实体是否被并发占用。':'按实体编号及释放时刻计算并发峰值，包含WIP；同一编号只算一套。增加资源须新增实体，不能把可用数量由1改大后重复计数。'});
  }
 }
 for(const crew of rows(d,'班组资源')){
  const id=crew['班组编号'],own=byCrew.get(id)||[],segments=own.flatMap(o=>(o.labor||[]).filter(l=>l.start<end&&l.end>start).map(l=>({...l,amount:o.people})));
  const common={id,kind:'crew',name:crew['班组名称']||id,taskIds:[...new Set(own.map(o=>o.parentTaskId||o.taskId))],operations:[...new Set(routes.filter(o=>o['班组编号']===id).map(o=>o['工序名称']||o['路线工序编号']))],sources:[{table:'班组资源',object:id,row:crew._row??null}],wipCount:own.filter(o=>o.kind==='WIP物理保留').length,unit:'人（同时占用）',parameters:{每班可用人数:Number(crew['每班可用人数']),标准日班次数:Number(crew['标准日班次数']),周日班次数:Number(crew['周日班次数'])}};
  if(shifts){
   const load=minuteCrewLoad(d,crew,segments,start,end);
   out.push({...common,...load,explanation:load.used===null?'实际参与人数或班组可用人数缺失。':'按实际参与分钟、清洗及在制统计同时人数。对比同一分钟的可用人数，计入冻结情景的分时增员。'});
   continue;
  }
  const unknown=segments.some(o=>!finite(o.amount));
  const points=[start,...segments.flatMap(o=>[o.start,o.end]),...dayCrewPoints(d,crew,day,day+1).map(n=>n*1440)].filter(n=>start<=n&&n<end);
  let used=0,available=dayCrewCapacity(d,crew,day),load=0,overload=false;
  for(const point of points){const n=segments.filter(o=>o.start<=point&&point<o.end).reduce((n,o)=>n+o.amount,0),cap=dayCrewCapacity(d,crew,point/1440),weight=cap>0?n/cap:n>0?Infinity:0;if(weight>load||n>used&&weight===load){used=n;available=cap;load=weight;}if(n>cap)overload=true;}
  out.push({...common,used:unknown?null:used,available,load:unknown||!Number.isFinite(load)?null:load,overload:!unknown&&overload,explanation:unknown?'历史占用缺少实际人数，不能按0计算峰值。':'在任务、WIP及人数变更边界检查同时用人，按实际人员参与段计算；班次数不直接乘为人数。工厂和班组日历还共同限制设备投产能力。'});
 }
 return out.sort((a,b)=>Number(b.overload)-Number(a.overload)||(b.load??-1)-(a.load??-1));
}
export function scheduleCapacityAnalysis(v,body){
 const run=v.run;if(!run?.result)throw Error('请先选择有结果的冻结运行');
 const timeUnit=run.result.timeUnit;
 if(!['day','minute'].includes(timeUnit))throw Error('冻结排程缺少受支持的时间单位');
 const minute=timeUnit==='minute',shifts=minute?minuteShiftLookup(v.input):null;
 const from=run.selection.startDay,to=run.selection.endDay,selectedDay=body.day===undefined?from:Number(body.day);
 if(!Number.isSafeInteger(selectedDay)||selectedDay<from||selectedDay>=to)throw Error('查看日期须在本次排程窗口内');
 const actual=equipmentActual(v),days=[],resolvedDays=new Map(),startsByDay=new Map();let resources;
 for(const task of actual.tasks)append(startsByDay,Math.floor(task.start/1440),task);
 function resolveDayInput(_,n){const stamp=hash(effectiveParameters(v.input,n,v.identity.scope));let d=resolvedDays.get(stamp);if(!d){d=capacityDayInput(v,n);resolvedDays.set(stamp,d);}return d;}
 for(let n=from;n<to;n++){
  // Calendar rows resolve their own dates. Reuse the detached resolution only
  // while the full native effective parameter set stays identical.
  const d=minute?v.input:resolveDayInput(v,n);
  const starts=startsByDay.get(n)||[],rs=resourceDay(actual,d,n,shifts,starts),pressure=rs.filter(r=>r.overload||r.load!==null&&r.load>=.9);
  days.push({day:n,date:date(v,n),taskCount:starts.length,pressure:pressure.length,peakLoad:Math.max(0,...rs.map(r=>r.load??0)),top:pressure.slice(0,3).map(r=>r.name)});if(n===selectedDay)resources=rs;
 }
 const demandSource=new Map(rows(v.input,'每日需求').map(d=>[d['需求编号'],d])),findings=new Map();
 for(const f of run.result.findings||[]){if(!findings.has(f.need))findings.set(f.need,[]);findings.get(f.need).push(f.message);}
 const demands=run.result.demandResults.map(r=>{
  const rawDue=demandSource.get(r.id)?.['最晚到货日'],due=rawDue!==''&&rawDue!=null&&Number.isFinite(Number(rawDue))?Number(rawDue):null;
  const arrival=finite(r.arrivalDay)?r.arrivalDay:null,complete=r.status==='scheduled'&&(r.unplannedQuantity??0)<=1e-6;
  const lateDays=complete&&arrival!==null&&due!==null?(minute&&finite(r.lateDays)?r.lateDays:Math.max(0,arrival-due)):null;
  return {id:r.id,productId:r.productId,quantity:r.quantity,arrivalDay:arrival,dueDay:due,lateDays,status:!complete?'unplanned':lateDays===null?'unknown':lateDays>0?'late':'on_time',reason:(findings.get(r.id)||[]).join('；')};
 });
 const options=scheduleCapacityOptions(v.input).filter(o=>o.table!=='工厂日历'||Number(o.object)>=from&&Number(o.object)<to);
 const productWeights=new Map();for(const r of demands)if(r.productId&&r.quantity>0)productWeights.set(r.productId,(productWeights.get(r.productId)||0)+r.quantity);
 const products=[...productWeights].map(([id,share])=>({id,share}));
 let theoretical=null,theoreticalError=null;
 if(minute){
  for(const d of days)try{
   const selected=minuteCapacityTheory(v.input,actual,shifts,d.day,d.date,products,d.day===selectedDay);
   d.capacityKg=selected.total;d.capacityError=null;
   if(d.day===selectedDay)theoretical={contract:'capacity-minute-upper-bound-v2',identity:v.identity,selected};
  }catch(e){d.capacityKg=null;d.capacityError=e.message;if(d.day===selectedDay)theoreticalError=e.message;}
 }else try{
  if(v.input.scenarioConditions?.personnel?.length||v.input.scenarioConditions?.overtime?.length)throw Error('本运行包含独立的分日增人或加班条件，理论模型未合并这些条件；请以实际占用和真实重排为准。');
  if(products.length>40)throw Error('所选运行超过40种成品，联合理论分析暂不生成；实际负荷仍完整显示。');
  // The native analysis contract accepts at most 31 days per request. Cover the
  // entire frozen scheduling window without substituting selected-day capacity
  // for other dates (calendars, stops and effective parameters can differ).
  for(let a=from;a<to;a+=31){
   const b=Math.min(to,a+31),detail=selectedDay>=a&&selectedDay<b?selectedDay:a;
   const block=analyzeCapacity(v,{identity:v.identity,products,mode:'fixed',scenario:{},fromDate:date(v,a),toDateInclusive:date(v,b-1),knownAsOfDate:date(v,run.selection.currentDay??from),detailDay:date(v,detail),thresholdPct:20},{resolveDayInput});
   for(const d of block.days){const target=days[d.day-from];target.capacityKg=d.total;target.capacityError=d.error||null;}
   if(detail===selectedDay){if(block.selected)theoretical=block;else theoreticalError=block.days.find(d=>d.day===selectedDay)?.error||'本日产能资料不完整';}
  }
 }catch(e){theoreticalError=e.message;}
 for(const d of days)if(d.capacityKg===undefined){d.capacityKg=null;d.capacityError=theoreticalError||'本日产能资料不完整';}
 const suggestions=scheduleCapacitySuggestions(v.input,options,resources,theoretical,selectedDay),taskIds=new Set(actual.tasks.map(t=>t.id));
 for(const r of resources)r.navigableTaskIds=r.taskIds.filter(id=>taskIds.has(id));
 const meaning='基于当前冻结排程的任务、在制、已知停机及有效配置。90%以上为优先核查的资源压力。';
 return {identity:v.identity,timeUnit,day:selectedDay,date:date(v,selectedDay),days,resources,demands,options,suggestions,theoretical,theoreticalError,...(minute?{bottlenecks:optimizationBottlenecks(v.input,run.result)}:{}),summary:{total:demands.length,onTime:demands.filter(r=>r.status==='on_time').length,late:demands.filter(r=>r.status==='late').length,unplanned:demands.filter(r=>r.status==='unplanned').length,unknown:demands.filter(r=>r.status==='unknown').length,tasks:actual.tasks.length,pressure:resources.filter(r=>r.overload||r.load!==null&&r.load>=.9).length},meaning:minute?meaning+'理论上限使用分钟模型连续松弛。未排约束来自本次试排记录。':meaning+'改善效果须由同基线真实重排验证。理论上限不扣既有任务。'};
}
