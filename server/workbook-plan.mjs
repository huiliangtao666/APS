import {checkedStockQuality,checkedPurchaseSource} from './workbook-material-verification.mjs';
import {dayCrewCapacity,dayCrewPoints,dayResourceCapacity} from './scenario-compare-day.mjs';
import {urgentDemandOrder,verifyUrgent} from './urgent-order-engine.mjs';
import {minuteMode,MINUTE_ORIGIN,MINUTE_ENGINE,minuteResourceCandidate,minuteShiftLookup,minuteOccupationLookup,knownMinuteStops,wipOccupations,boundary,minuteTime,weightSharedResource} from './workbook-minute.mjs';
import {verifyMinutePlan} from './workbook-minute-verify.mjs';
import {selectionDataset} from './workbook-selection.mjs';
import {effectiveParameters,parameterDayRatio} from './parameter-contract.mjs';
import {supplyReadiness,supplyLots} from './workbook-supply.mjs';
import {rows,index,dayMinute,procurement,refreshDerived,PROFILE,hash} from './workbook-model.mjs';
import {quantityMath as Q} from '../src/lib/material-allocation.mjs';
import {statusVariant,calculateStatusCandidates,changedTaskIds} from './urgent-status-policy.mjs';
import {MATERIAL_POLICY,MATERIAL_RECOVERY_POLICY,makeReplenishment,verifyReplenishments} from './workbook-replenishment.mjs';
import {DAY_WAIT_CONTRACT,dayMaxWaitMinutes,hasDayWaitContract} from '../src/lib/workbook-wait.mjs';
import {orderOptimizationDemands,optimizationSignature} from './workbook-optimization.mjs';
import {deliveryLimitIssues} from './workbook-delivery-limit.mjs';
import {mergeKey,mergedDelivery} from './workbook-demand-merge.mjs';
import {shiftBackfillEnabled,validateSchedulingPolicy} from './workbook-scheduling-policy.mjs';
const NUMBER_RESIDUAL=1e-9;
function computedQuantity(value){
 const [digits,exponent]=String(value).split('e');
 const decimal=Q.q(digits);
 if(!exponent)return decimal;
 const power=BigInt(exponent);
 return power<0n?{n:decimal.n,d:decimal.d*10n**(-power)}:{n:decimal.n*10n**power,d:decimal.d};
}
const exact=v=>Q.exact(computedQuantity(v)),number=e=>Q.num(Q.fromExact(e));
const overlap=(a,b)=>a.start<b.end&&b.start<a.end;
export function workbookNeed(b,target) {let v=Q.div(Q.mul(Q.q(String(b['子项基准用量'])),computedQuantity(target)),Q.q(String(b['父项基准产出千克'])));if(b['数量单位']==='个')v=Q.ceil(v);return Q.exact(v);}
export function calculateWorkbook(data,selection,strategy,options) {
 validateSchedulingPolicy(data,selection);
 const mergeDemands=selection.allowDemandMerge===true&&options?.mergeDemands!==false;
 if(data.urgentOrder?.statusPolicy&&!data.urgentOrder.statusVariant)return calculateStatusCandidates(data,selection,calculateWorkbookCore,verifyWorkbookPlan);
 if(strategy==='backfill'){
  if(options?.retainedTrial?.delivery&&!data.urgentOrder){
   const {backfill,...plan}=calculateWorkbookBackfill(data,selection,{...options,mergeDemands});
   return options.basePlan.backfill?{...plan,backfill:options.basePlan.backfill}:plan;
  }
  if(shiftBackfillEnabled(selection)&&(!data.urgentOrder&&!data.scenarioConditions||options?.capacityRefinement))
   return calculateWorkbookBackfill(data,selection,{...options,mergeDemands});
  return options?.basePlan??calculateWorkbookCore(data,selection,'cleaning',undefined,mergeDemands);
 }
 return calculateWorkbookCore(data,selection,strategy,undefined,mergeDemands);
}
function calculateWorkbookBackfill(data,selection,{budgetMs=105_000,basePlan,mergeDemands=false,retainedTrial,priorityDemandIds}={}) {
 const deadline=Date.now()+budgetMs;
 const base=basePlan??calculateWorkbookCore(data,selection,'cleaning',undefined,mergeDemands);
 if(base.verification.status!=='pass')return base;
 const released=new Set(retainedTrial?.releaseDemandIds);
 const scheduled=base.demandResults.filter(r=>r.status==='scheduled'&&!released.has(r.id)),held=new Set(scheduled.map(r=>r.id));
 if(base.status!=='partial'&&!released.size)return {...base,backfill:{seedScheduled:held.size,added:0,onTime:0,late:0,examined:0,attempts:0,stop:'finished'}};
 const priority=new Map((retainedTrial?.priorityDemandIds||priorityDemandIds)?.map((id,i)=>[id,i]));
 const remaining=base.demandResults.filter(r=>!held.has(r.id)).toSorted((a,b)=>
  (priority.get(a.id)??priority.size)-(priority.get(b.id)??priority.size)||
  a.latestArrivalDay-b.latestArrivalDay||a.quantity-b.quantity||a.id.localeCompare(b.id));
 const allIds=new Set(base.demandResults.map(r=>r.id));
 const protectedAssignments=plan=>optimizationSignature({
  tasks:plan.tasks.filter(t=>held.has(t.orderId)||!allIds.has(t.orderId)),
  demandResults:plan.demandResults.filter(r=>held.has(r.id))
 });
 const {startDay,endDay}=base.conditions;
 const unitsPerDay=base.timeUnit==='minute'?1440:1;
 const firstFreeDay=base.tasks.reduce((day,task)=>Math.max(day,Math.ceil(task.end/unitsPerDay)),startDay);
 const trialStart=!retainedTrial&&firstFreeDay<endDay?firstFreeDay:startDay;
 const trialDays=Array.from({length:endDay-trialStart},(_,index)=>trialStart+index);
 const deliveryTrial=retainedTrial?.delivery;
 const extended=!deliveryTrial&&base.timeUnit==='minute'&&(endDay-startDay>14||selection.maxLateDays!==undefined)&&!data.urgentOrder
  ?{from:startDay+14,days:Array.from({length:endDay-startDay},(_,i)=>startDay+i),tried:new Map(),examined:0,attempts:0,added:0}:null;
 const recovery={held,trialDays,workByDay:new Map(),deadline,examined:0,attempts:0,budgetReached:false,extended,mergedBatches:base.demandMerge?.batches||[],
  ...(retainedTrial?{retained:retainedMinuteTrial(base,allIds,held),preferredMachines:retainedTrial.preferredMachines,deliveryTrial}:{}),
 };
 const replay=calculateWorkbookCore(data,selection,[...held,...remaining.map(r=>r.id)],recovery,mergeDemands);
 const protectedChanged=protectedAssignments(replay)!==protectedAssignments(base);
 if(replay.verification.status!=='pass'||protectedChanged) {
  return {...base,backfill:{seedScheduled:held.size,added:0,onTime:0,late:0,examined:recovery.examined,stop:'base_preserved',
   rejectedCheck:{status:replay.verification.status,issues:replay.verification.issues.slice(0,5),protectedAssignmentsChanged:protectedChanged}}};
 }
 const added=replay.demandResults.filter(r=>r.status==='scheduled'&&!held.has(r.id));
 const late=added.filter(r=>r.lateDays>0).length;
 return {...replay,backfill:{seedScheduled:held.size,added:added.length,onTime:added.length-late,late,examined:recovery.examined,
  attempts:recovery.attempts,stop:recovery.budgetReached?'budget':'finished',...(extended?{extended:{examined:extended.examined,attempts:extended.attempts,added:extended.added,withinFiveDays:extended.withinFiveDays}}:{})}};
}
function retainedMinuteTrial(base,allIds,held) {
 if(base.timeUnit!=='minute'||base.urgentOrder)throw Error('保留工序试排仅适用于独立分钟排程');
 const keep=id=>!allIds.has(id)||held.has(id);
 const batches=(base.demandMerge?.batches||[]).filter(b=>b.demands.some(r=>held.has(r.id)));
 if(batches.some(b=>b.demands.some(r=>!held.has(r.id))))throw Error('局部重排须整批保留或释放');
 const tasks=base.tasks.filter(t=>keep(t.orderId));
 const allocations=base.allocations.filter(a=>keep(a.need));
 const supplyIds=new Set(allocations.map(a=>a.supplyId));
 const plans=(base.replenishmentPlans||[]).filter(r=>supplyIds.has('replenishment:'+r.id));
 const balances=new Map();
 for(const a of allocations)balances.set(a.supplyId,(balances.get(a.supplyId)||0)+a.quantity);
 return {tasks,allocations,plans,balances,batches,results:base.demandResults.filter(r=>held.has(r.id)),
  findings:base.findings.filter(f=>keep(f.need)),
  recovery:(base.materialRecovery||[]).filter(r=>keep(r.need)),
  wipFailures:new Set(base.findings.filter(f=>f.code==='WIP_REMAINING').map(f=>f.need)),
 };
}
function calculateWorkbookCore(data,selection,strategy,recovery,mergeDemands=false) {
 if(data.urgentOrder&&selection.demandIds!==undefined)throw Error('插单运行须纳入全部原单与已生效插单，不接受需求筛选');
 const resolved=refreshDerived(structuredClone(data),selection.startDay??1),sourceIdentity={mappingHash:hash(data.mapping),parameterHash:hash(rows(data,'配置参数'))},d=selectionDataset(resolved,selection),ready=supplyReadiness(d);if(!ready.ready)throw Error('数据尚未就绪：'+ready.issues.map(i=>i.code+':'+i.message).join('；'));
 const current=selection.currentDay??1,start=selection.startDay??current,end=selection.endDay??start+14,isMinute=minuteMode(d),currentMinute=selection.currentMinute??current*1440;
 const shiftLookup=isMinute?minuteShiftLookup(d):undefined;
 const occupationLookup=isMinute?minuteOccupationLookup():undefined, minuteStops=isMinute?knownMinuteStops(d,currentMinute):undefined;
 if(![current,start,end].every(Number.isInteger)||current<0||start<current||end<=start||end>44)throw Error('日窗口无效');
 const mats=index(d,'物料主数据','物料编号'),customers=index(d,'客户与交付','客户编号'),calendar=index(d,'工厂日历','日序');
 const routes=[...rows(d,'工艺路线'),...d.mapping.sfRoutes],resources=rows(d,'设备与工装').map(r=>({...r}));
 for(const r of d.mapping.resources||[])if(!resources.some(s=>s['资源编号']===r.id))resources.push({'资源编号':r.id,'资源类别':r.kind,'资源组编号':r.group,'可用数量':r.units,'单次批量上限千克':r.batch_kg,'标准日产能千克':r.daily_kg,'同时占位上限千克':r.occupancy_kg||''});
 const standardBatch=d.parameterContract?Number(effectiveParameters(d,start,d.parameterContext?.scope).find(p=>p['对象编号']==='GLOBAL'&&p['参数名称']==='标准生产批量千克')?.['参数值']??Infinity):Infinity;
 const urgent=d.urgentOrder,retained=recovery?.retained,seedAllocationHashes=new Set((urgent?.seedAllocations||[]).map(a=>hash(a))),seedIds=new Set(urgent?.seedTasks.map(t=>t.id)||[]),usedGroups=new Set(),pendingWips=new Map();
 if(retained&&urgent)throw Error('隔离试排不能与执行计划共用');
 const replenishmentPlans=structuredClone(retained?.plans??(urgent?.seedReplenishmentPlans||[]).filter(r=>urgent.seedAllocations.some(a=>a.supplyId==='replenishment:'+r.id))),materialRecovery=structuredClone(retained?.recovery??[]);let planningFloor=start;const materialFloors=new Map(),routeFloors=new Map();
 const tasks=(retained?.tasks??urgent?.seedTasks??[]).map(t=>({...structuredClone(t),start:t.start/(isMinute?1440:1),end:t.end/(isMinute?1440:1),duration:(t.end-t.start)/(isMinute?1440:1),...(isMinute?{durationMinutes:t.end-t.start}:{startMinute:dayMinute(t.start),endMinute:dayMinute(t.end)})})),allocations=structuredClone(retained?.allocations??urgent?.seedAllocations??[]),shortages=[],suggestions=[],findings=structuredClone(retained?.findings??[]),occupancy=[],daily=new Map(),lots=[];
 let serial=retained?Math.max(0,...[...tasks.flatMap(t=>[t.id,t.productionId]),...replenishmentPlans.map(p=>p.id)].map(id=>Number(/\d+$/.exec(id)?.[0]??0))):0;
 const activeStops=rows(d,'停机安排').filter(r=>Number(r['可知日'])<=(urgent?.observationDay??current));
 lots.push(...supplyLots(d));
 for(const r of replenishmentPlans)lots.push({id:'replenishment:'+r.id,material:r.materialId,quantity:r.quantity,used:0,ready:r.availableMinute/1440,expiry:r.expiryMinute/1440,quality:true,conditional:true,source:{replenishmentPlanId:r.id,status:r.status}});
 if(d.urgentWorkspace)for(const lot of lots)if(d.urgentWorkspace.qualityAffected.includes(lot.id))lot.quality=false;
 if(urgent||retained){for(const a of allocations){const lot=lots.find(l=>l.id===a.supplyId);if(lot){lot.used+=a.quantity;if(lot.used>lot.quantity+1e-6)throw Error('已保留投料超过原供给 '+a.supplyId);}}for(const t of tasks){occupancy.push({start:t.start,end:t.end,resource:t.machine,quantity:t.quantity,tools:t.tools,toolEnd:t.toolEndMinute,crew:t.crew,people:t.people,labor:t.laborIntervals,productId:t.productId,cleaning:t.cleaning,taskId:t.id});if(t.cleaning)occupancy.push({...t.cleaning,start:t.cleaning.start/1440,end:t.cleaning.end/1440,tools:[],labor:[{start:t.cleaning.start,end:t.cleaning.end}],taskId:t.id+'-CLEAN'});const key=t.machine+'|'+Math.floor(t.start);daily.set(key,(daily.get(key)||0)+t.quantity);}}
 if(isMinute)for(const l of lots.filter(l=>!l.id.startsWith('replenishment:'))){const r=rows(d,l.source.sheet).find(r=>r._row===l.source.row);l.ready=l.ready===null?null:(l.id.startsWith('inventory:')&&Number(r?.['放行日'])<=Number(r?.['快照日'])&&Number(r?.['快照日'])===0?1440:l.ready*1440+boundary(d,'日粒度放行时点分钟',start,'CAL'))/1440;l.expiry=(l.expiry*1440+boundary(d,'批次到期日内失效分钟',start))/1440;if(l.id.startsWith('draft:')&&(d.drafts||[]).some(r=>r.id===l.id.slice(6)&&r.replenishmentPlanId))l.ready=Math.max(l.ready,(Number((d.drafts||[]).find(r=>r.id===l.id.slice(6)).availableDay)*1440+boundary(d,'日粒度到货时点分钟',start,'CAL'))/1440);if(l.id.startsWith('transit:')){const supplier=rows(d,'供应商与供货条件').find(x=>x['供货关系编号']===r?.['供货关系编号']);l.ready=Math.max(l.ready,(Number(r?.['约定到货日'])*1440+boundary(d,'日粒度到货时点分钟',start,'CAL')+Number(supplier?.['检验天数'])*1440)/1440);}}
 // Reserve every relevant already-started physical occupation before planning
 // any remaining WIP. A failed continuation cannot release historical locks.
 if(urgent)for(const w of d.mapping.wip_remaining){const day=Math.floor(isMinute?w.current_occupancy_minute_interval[0]/1440:w.current_occupancy_day_interval[0]);if(day>=start&&day<end){const key=w.resource+'|'+day;daily.set(key,(daily.get(key)||0)+w.quantity);}}
 if(isMinute)occupancy.push(...wipOccupations(d,start*1440,end*1440).map(o=>({...o,start:o.start/1440,end:o.end/1440})));
 for(const w of !isMinute&&d.parameterPrecedence?d.mapping.wip_remaining||[]:[]){const startAt=Math.max(start,w.current_occupancy_day_interval[0]),endAt=w.current_occupancy_day_interval[1];if(endAt>startAt)occupancy.push({start:startAt,end:endAt,resource:w.resource,crew:w.remaining_labor_pool,people:Number(w.remaining_labor_count),tools:(d.mapping.tool_pools[w.remaining_tool_type]||[]).slice(0,Number(w.remaining_tool_count)),taskId:w.id});}

 function qualifiedLots(id,day,need,consumer){const demand=consumer===need?rows(d,'每日需求').find(r=>r['需求编号']===need&&r['成品编号']===id):null,customer=demand?customers.get(demand['客户编号']):null,minExpiry=demand?day+Number(customer['运输天数'])+Number(demand['到货剩余保质天数']):day;return lots.filter(l=>l.material===id&&l.quality&&l.ready!==null&&l.ready<=day&&day<l.expiry&&l.expiry>=minExpiry).sort((a,b)=>a.expiry-b.expiry||a.id.localeCompare(b.id));}
 function allocate(id,qty,day,need,kind,consumer=need){
  let left=qty;
  for(const l of qualifiedLots(id,day,need,consumer)){
   const take=Math.min(left,Math.max(0,l.quantity-l.used));
   // A binary subtraction can leave a tiny positive balance on an exhausted lot.
   if(take<NUMBER_RESIDUAL)continue;
   l.used+=take;left-=take;
   allocations.push({need,materialId:id,supplyId:l.id,quantity:take,unit:mats.get(id)['基础单位'],exactQuantity:exact(take),feedDay:day,conditional:l.conditional,kind,consumer,source:l.source});
   if(left<NUMBER_RESIDUAL)return 0;
  }
  return Math.max(0,left);
 }
 function feedSupply(a){
  const lot=lots.find(l=>l.id===a.supplyId);if(lot)return lot;
  if(!a.supplyId.startsWith('production:'))return undefined;
  const final=tasks.find(t=>t.id===a.source.taskId),outputs=final?tasks.filter(t=>t.productionId===final.productionId&&t.routeStepId===final.routeStepId):[];
  const ready=outputs.length?Math.max(...outputs.map(t=>t.end)):null;
  return {ready,expiry:ready===null?null:ready+Number(mats.get(a.materialId)['保质天数']),source:a.source};
 }
 function miss(id,qty,day,need){if(qty<1e-9)return;const m=mats.get(id);const shortage={id:'SHORT-'+(++serial),materialId:id,quantity:qty,unit:m['基础单位'],needDay:day,need,source:m._cells?{sheet:'物料主数据',row:m._row}:null};shortages.push(shortage);
  if(m['物料来源']!=='制造'){const suppliers=rows(d,'供应商与供货条件').filter(r=>r['物料编号']===id).sort((a,b)=>Number(a['采购优先级'])-Number(b['采购优先级']));if(suppliers[0]){const s=suppliers[0];suggestions.push({...shortage,netGap:qty,...procurement(qty,s,day,urgent?.observationDay??current),supplierId:s['供应商编号'],relationId:s['供货关系编号'],status:'reference',sourceVersion:d.version});}}
 }
 function resourceJobs(route,qty,earliest,previous,need,productId,productionId,diagnostic,singleBatch=false){
  const candidates=resources.filter(r=>r['资源类别']==='设备'&&r['资源组编号']===route['设备组编号']&&(!d.parameterContract||r['可用数量']===undefined||Number(r['可用数量'])>0));
  const crew=rows(d,'班组资源').find(r=>r['班组编号']===route['班组编号']),people=Number(route['需求人数']),toolCount=Number(route['每批工装套数']),pool=(d.mapping.tool_pools[route['所需工装类型']]||[]).filter(id=>!d.parameterContract||Number(resources.find(r=>r['资源编号']===id)?.['可用数量'])>0);
  const maxPeople=Number(crew?.['每班可用人数'])+Math.max(0,...(d.scenarioConditions?.personnel||[]).filter(x=>x.crew===crew?.['班组编号']).map(x=>x.after-x.before));
  if(!candidates.length||!crew||people>maxPeople||toolCount>pool.length){
   if(diagnostic)diagnostic.blockers=[...(!candidates.length?['equipment']:[]),...(!crew||people>maxPeople?['crew']:[]),...(toolCount>pool.length?['tools']:[])];
   return null;
  }
  let left=qty,cursor=Math.max(earliest,routeFloors.get(route['路线工序编号'])??start,urgent?(isMinute?urgent.effectiveMinute/1440:urgent.effectiveDay):earliest),last=previous,firstStart;
  while(left>1e-9){let chosen;
   if(isMinute)chosen=minuteResourceCandidate({d,route,quantity:left,earliest:cursor,end,occupancy,daily,resources,crew,pool,standardBatch,currentMinute,predecessor:tasks.find(t=>t.id===last),orderId:need,shiftLookup,occupationLookup,stops:minuteStops,diagnostic,singleBatch,preferredMachine:recovery?.preferredMachines?.[need]?.[route['路线工序编号']]});
   for(let day=Math.max(start,Math.floor(cursor));!isMinute&&day<end&&!chosen;day++){
    const c=calendar.get(String(day));if(!c)continue;const ratio=parameterDayRatio(d,c,crew,day);if(ratio<=0&&!(d.scenarioConditions?.timeUnit==='day'&&d.scenarioConditions.overtime.some(o=>o.crew===crew['班组编号']&&o.start<=day&&day<o.end)))continue;
    for(const r of candidates){const id=r['资源编号'];if(activeStops.some(s=>s['资源编号']===id&&Number(s['开始日'])<=day&&day<Number(s['结束日'])))continue;
     const toolCaps=pool.map(t=>Number(resources.find(x=>x['资源编号']===t)?.['单次批量上限千克'])).filter(n=>n>0).sort((a,b)=>b-a);const toolLimit=d.parameterContract&&toolCount&&toolCaps.length===pool.length?toolCaps.slice(0,toolCount).reduce((n,c)=>n+c,0):Infinity;
     const rawCapacity=dayResourceCapacity(d,r,crew,c,day),supported=rawCapacity.extras.filter(o=>people<=o.people&&pool.filter(id=>o.tools.includes(id)).length>=toolCount),extra=supported.reduce((n,o)=>n+o.capacityKg,0),variants=extra>0?[{total:rawCapacity.regular+extra,extra,extras:supported},{total:rawCapacity.regular,extra:0,extras:[]}]:[{total:rawCapacity.regular,extra:0,extras:[]}];
     for(const dayCapacity of variants){const capacity=dayCapacity.total,key=id+'|'+day,available=capacity-(daily.get(key)||0),batch=Math.min(left,Number(r['单次批量上限千克']),available,Number(r['同时占位上限千克'])||Infinity,toolLimit,standardBatch);if(!(batch>0)||!(capacity>0))continue;
     const span=Number(route['跨日历时天数']),duration=span>0?span:Math.max(1/1440,Math.ceil(batch/capacity*1440)/1440);
     let at=Math.max(day,cursor);const relevant=occupancy.filter(x=>x.end>at);
     const points=[at,...relevant.map(o=>o.end).filter(t=>t>=at&&t<day+1)].sort((a,b)=>a-b);
     for(at of points){const until=at+duration;if((span===0&&until>day+1+1e-9)||until>end)continue;
      const job={start:at,end:until};if(activeStops.some(s=>s['资源编号']===id&&overlap(job,{start:Number(s['开始日']),end:Number(s['结束日'])})))continue;
      if(span>0&&Array.from({length:Math.ceil(until)-Math.floor(at)},(_,i)=>calendar.get(String(Math.floor(at)+i))).some(c=>!c||Number(c['生产班次数'])<=0))continue;
      const conflict=relevant.filter(o=>overlap(o,job));if(conflict.some(o=>o.resource===id))continue;
      if(dayCapacity.extra>0&&(people>Math.min(...dayCapacity.extras.map(o=>o.people))||toolCount>0&&!pool.some(t=>dayCapacity.extras.every(o=>o.tools.includes(t)))))continue;
      const times=[at,...conflict.map(o=>o.start).filter(t=>t>=at&&t<until),...dayCrewPoints(d,crew,at,until)];if(times.some(t=>people+conflict.filter(o=>o.crew===crew['班组编号']&&o.start<=t&&t<o.end).reduce((n,o)=>n+o.people,0)>dayCrewCapacity(d,crew,t)))continue;
      const tools=pool.filter(t=>(!dayCapacity.extra||dayCapacity.extras.every(o=>o.tools.includes(t)))&&!conflict.some(o=>o.tools.includes(t))&&(!d.parameterContract||!Number(resources.find(x=>x['资源编号']===t)?.['单次批量上限千克'])||batch<=Number(resources.find(x=>x['资源编号']===t)['单次批量上限千克'])*toolCount)).slice(0,toolCount);if(tools.length<toolCount)continue;
      chosen={...job,resource:id,crew:crew['班组编号'],people,tools,quantity:batch,key,route,scenarioExtraIds:dayCapacity.extras.map(o=>o.id)};break;
     }if(chosen)break;
     }if(chosen)break;
    }
   }
   if(!chosen)return null;
   const originalTaskIds=urgent?.statusPolicy?.baselineTasks.filter(t=>t.productionId===productionId&&t.routeStepId===route['路线工序编号']&&[...urgent.statusVariant.relaxedStartedTaskIds,...urgent.statusVariant.unlockedTaskIds].includes(t.id)).map(t=>t.id)||[];
   const task={id:(urgent?'UO-'+urgent.planId+'-R'+urgent.revision+'-':'DAY-')+'T'+(++serial),orderId:need,productId,productionId,operation:route['工序编号'],routeStepId:route['路线工序编号'],label:route['工序名称'],machine:chosen.resource,resource:chosen.resource,start:chosen.start,end:chosen.end,startMinute:isMinute?Math.round(chosen.start*1440):dayMinute(chosen.start),endMinute:isMinute?Math.round(chosen.end*1440):dayMinute(chosen.end),duration:chosen.end-chosen.start,predecessor:last||'',quantity:chosen.quantity,crew:chosen.crew,people:chosen.people,tools:chosen.tools,...(isMinute?{laborIntervals:chosen.labor,toolEndMinute:chosen.toolEnd,cleaning:chosen.cleaning,physicalStatus:'未提供',durationMinutes:Math.round((chosen.end-chosen.start)*1440)}:{}),source:{...(chosen.scenarioExtraIds?.length?{scenarioExtraConditionIds:chosen.scenarioExtraIds}:{}),...(originalTaskIds.length?{originalTaskIds}:{}),...(urgent?{blockingTaskIds:occupancy.filter(o=>Math.round(o.end*1440)===Math.round(chosen.start*1440)-(chosen.cleaning?chosen.cleaning.end-chosen.cleaning.start:0)&&(o.resource===chosen.resource||o.crew===chosen.crew||o.tools?.some(t=>chosen.tools.includes(t)))).map(o=>o.taskId)}:{}),sheet:route._row?'工艺路线':'仿真补充路线',row:route._row||null,mappingVersion:d.mapping.version}};
   firstStart??=chosen.start;tasks.push(task);if(chosen.cleaning)occupancy.push({...chosen.cleaning,start:chosen.cleaning.start/1440,end:chosen.cleaning.end/1440,tools:[],labor:[{start:chosen.cleaning.start,end:chosen.cleaning.end}],taskId:task.id+'-CLEAN'});occupancy.push({...chosen,taskId:task.id});daily.set(chosen.key,(daily.get(chosen.key)||0)+chosen.quantity);left-=chosen.quantity;cursor=chosen.end;last=task.id;
  }return {start:firstStart,end:cursor,last};
 }
 function produce(id,qty,needDay,need,depth=0,consumer=need){if(urgent)for(const w of [...pendingWips.values()].filter(w=>w.product===id))continueWip(w);if(depth>mats.size)throw Error('BOM循环');const m=mats.get(id),supplyFloor=Math.max(planningFloor,materialFloors.get(id)??start);let supplyDay=Math.max(needDay,supplyFloor);
  if(m['物料来源']!=='制造'){
   const candidates=[Math.max(start,supplyFloor,needDay),...lots.filter(l=>l.material===id&&l.quality).map(l=>Math.max(start,supplyFloor,needDay,l.ready??Infinity))].filter(day=>day<end).sort((a,b)=>a-b);
   supplyDay=candidates.find(day=>qualifiedLots(id,day,need,consumer).reduce((n,l)=>n+Math.max(0,l.quantity-l.used),0)>=qty-1e-9)??Math.max(needDay,supplyFloor);
  }
  const fromAllocation=allocations.length,remaining=allocate(id,qty,supplyDay,need,'需求',consumer);if(isMinute)for(const a of allocations.slice(fromAllocation)){a.feedMinute=Math.round(supplyDay*1440);a.feedDay=Math.floor(supplyDay);}if(remaining<1e-9)return {ok:true,ready:Math.max(start,supplyDay),task:''};
  if(m['物料来源']!=='制造'){
   const options={id:'REPL-'+(urgent?urgent.planId+'-'+urgent.revision:'DAY')+'-'+(++serial),materialId:id,quantity:remaining,needDay:supplyDay,need,currentDay:urgent?.observationDay??Math.max(current,Math.floor((urgent?.observationMinute??currentMinute)/1440)),currentMinute:Math.max(currentMinute,urgent?.observationMinute??0),startDay:start};
   const proposed=makeReplenishment(d,options);
   if(proposed){const at=Math.max(supplyDay,proposed.availableMinute/1440);if(at>=end){findings.push({code:'REPLENISHMENT_OUTSIDE_WINDOW',need,materialId:id,message:'补料预计可用时间超出本次排程窗口，请延长窗口或维护可行供货条件',evidence:{kind:'replenishment-window',timeUnit:'day',available:at,windowEnd:end,quantity:remaining,unit:m['基础单位']}});miss(id,remaining,supplyDay,need);return {ok:false};}const fromExisting=allocations.length,net=allocate(id,remaining,at,need,'需求',consumer);if(isMinute)for(const a of allocations.slice(fromExisting)){a.feedMinute=Math.round(at*1440);a.feedDay=Math.floor(at);}if(net<1e-9)return {ok:true,ready:at,task:''};
    // At the later arrival time an earlier MOQ surplus may now be usable.
    const plan=makeReplenishment(d,{...options,quantity:net});if(plan){replenishmentPlans.push(plan);lots.push({id:'replenishment:'+plan.id,material:id,quantity:plan.quantity,used:0,ready:plan.availableMinute/1440,expiry:plan.expiryMinute/1440,quality:true,conditional:true,source:{replenishmentPlanId:plan.id,status:plan.status}});
     const from=allocations.length,left=allocate(id,net,at,need,'已提交补料计划（待确认）',consumer);if(isMinute)for(const a of allocations.slice(from)){a.feedMinute=Math.round(at*1440);a.feedDay=Math.floor(at);}if(left<1e-9)return {ok:true,ready:at,task:''};
    }
   }
   miss(id,remaining,supplyDay,need);return {ok:false};
  }
  let left=remaining,lastResult;
  for(const g of urgent?.baseGroups.filter(g=>g.orderId===need&&g.productId===id&&!usedGroups.has(g.id))||[]){const available=g.quantity-g.outputConsumed;if(available<=1e-9){usedGroups.add(g.id);continue;}usedGroups.add(g.id);const amount=Math.min(left,available),made=manufacture(id,g.quantity,need,depth,g.id,consumer,amount);if(!made.ok)return made;left-=amount;lastResult=made;if(left<1e-9)return made;}
  return left>1e-9?manufacture(id,left,need,depth,(urgent?'UO-'+urgent.planId+'-R'+urgent.revision+'-':'')+'MAKE-'+(++serial),consumer,left):lastResult;
 }
 function maximumWaitExceeded(route,job,previous,need){
  if(!previous?.routeStepId||previous.routeStepId===route['路线工序编号'])return false;
  const field='最大等待天数',configured=Number(route[field]);
  const comparedWait=job.start-previous.end,limit=dayMaxWaitMinutes(configured)/1440;
  if(comparedWait<=limit+1e-9)return false;
  findings.push({code:'MAX_WAIT',message:'前序完成后的等待超过配置上限，候选已撤销',need,routeStepId:route['路线工序编号'],sheet:'工艺路线',row:route._row,field,cell:route._cells?.[field],evidence:{kind:'max-wait',timeUnit:'day',predecessorTaskId:previous.id,predecessorRouteStepId:previous.routeStepId,predecessorEnd:previous.end,candidateStart:job.start,comparedWait,maxWait:configured,waitingContract:DAY_WAIT_CONTRACT,effectiveMaxWaitMinutes:dayMaxWaitMinutes(configured),comparison:'实际时点差（含跨日间隔）'}});
  return true;
 }
 function manufacture(id,remaining,need,depth,callId,consumer,outputQuantity,singleBatch=false){const m=mats.get(id);
  const rs=routes.filter(r=>r['成品编号']===id).sort((a,b)=>Number(a['工序顺序'])-Number(b['工序顺序']));if(!rs.length)throw Error('制造路线缺项 '+id);let at=Math.max(start,planningFloor,materialFloors.get(id)??start,urgent?(isMinute?urgent.effectiveMinute/1440:urgent.effectiveDay):start),prev='',okay=true;
  for(const route of rs){const retained=tasks.filter(t=>seedIds.has(t.id)&&t.productionId===callId&&t.routeStepId===route['路线工序编号']),retainedQty=retained.reduce((n,t)=>n+t.quantity,0),routeQuantity=Math.max(0,remaining-retainedQty);if(retainedQty>remaining+1e-6)throw Error('受保护批量超过目标，不能缩量 '+callId);if(retained.length){at=Math.max(at,...retained.map(t=>t.end));prev=retained.sort((a,b)=>b.end-a.end)[0].id;}if(routeQuantity<1e-9)continue;const feedConsumer=callId+'|'+route['路线工序编号'];const feed=rows(d,'物料清单').filter(b=>b['父项编号']===id&&Number(b['生效日'])<=Math.floor(at)&&Math.floor(at)<Number(b['失效日'])&&d.mapping.feed_mappings.some(f=>f.bom_id===b['用量关系编号']&&f.route_step_id===route['路线工序编号']));
   for(const b of feed){const protectedFeed=urgent?.statusPolicy?allocations.filter(a=>a.consumer===feedConsumer&&a.materialId===b['子项编号']&&seedAllocationHashes.has(hash(a))).reduce((n,a)=>n+a.quantity,0):0,n=Math.max(0,number(workbookNeed(b,urgent?.statusPolicy?remaining:routeQuantity))-protectedFeed),child=produce(b['子项编号'],n,isMinute?at:Math.floor(at),need,depth+1,feedConsumer);if(!child.ok)okay=false;else at=Math.max(at,child.ready);}
   if(!okay)break;const diagnostic=isMinute?{}:undefined;const job=resourceJobs(route,routeQuantity,at+(prev?Number(route['最小等待天数']||0):0),prev,need,id,callId,diagnostic,singleBatch);if(!job){findings.push({code:'FINITE_CAPACITY',message:'有限资源/日容量/窗口不能安排 '+id+' '+route['工序名称'],need,routeStepId:route['路线工序编号'],sheet:'工艺路线',row:route._row,field:'设备组编号',cell:route._cells?.['设备组编号']||'',evidence:{kind:'finite-capacity',timeUnit:isMinute?'minute':'day',...diagnostic,group:route['设备组编号'],crew:route['班组编号'],toolType:route['所需工装类型'],quantity:remaining,earliest:(at+(prev?Number(route['最小等待天数']||0):0))*(isMinute?1440:1),windowEnd:end*(isMinute?1440:1)}});okay=false;break;}if(!isMinute){if(maximumWaitExceeded(route,job,tasks.find(t=>t.id===prev),need)){okay=false;break;}}else {if(prev&&(d.parameterContract?(job.start-at)>(isMinute?Number(route['最大等待分钟'])/1440:Number(route['最大等待天数']))+1e-9:Math.floor(job.start)-Math.floor(at)>Number(route['最大等待天数']))){okay=false;findings.push({code:'MAX_WAIT',message:'前序完成后的等待超过配置上限，候选已撤销',need,routeStepId:route['路线工序编号'],sheet:'工艺路线',row:route._row,field:isMinute?'最大等待分钟':'最大等待天数',cell:route._cells?.[isMinute?'最大等待分钟':'最大等待天数'],evidence:{kind:'max-wait',timeUnit:isMinute?'minute':'day',predecessorEnd:at*(isMinute?1440:1),candidateStart:job.start*(isMinute?1440:1),comparedWait:d.parameterContract?(job.start-at)*(isMinute?1440:1):Math.floor(job.start)-Math.floor(at),maxWait:Number(route[isMinute?'最大等待分钟':'最大等待天数']),comparison:d.parameterContract?'实际时点差':'候选开始日期减前序完成日期（整数日期差）'}});break;}}const consumption=allocations.filter(a=>a.consumer===feedConsumer&&!seedAllocationHashes.has(hash(a)));for(const a of consumption){const supply=feedSupply(a),feedAt=isMinute||a.supplyId.startsWith('production:')?job.start:Math.floor(job.start);if(supply&&(supply.ready===null||supply.expiry===null||!(supply.ready<=feedAt)||!(feedAt<supply.expiry))){okay=false;findings.push({code:'MATERIAL_AT_ACTUAL_FEED',message:'实际投料日的供给资格/效期不成立，候选已撤销',need,routeStepId:route['路线工序编号'],materialId:a.materialId,sheet:'物料清单',field:'投料位置',evidence:{kind:'material-at-feed',timeUnit:isMinute?'minute':'day',supplyId:a.supplyId,quantity:a.quantity,unit:mats.get(a.materialId)?.['基础单位'],allocatedFeed:isMinute?(a.feedMinute??a.feedDay*1440):a.feedDay,candidateStart:job.start*(isMinute?1440:1),actualFeed:feedAt*(isMinute?1440:1),ready:supply.ready===null?null:supply.ready*(isMinute?1440:1),expiry:supply.expiry*(isMinute?1440:1),supplySource:supply.source}});}a.feedDay=isMinute?Math.floor(job.start):job.start;if(isMinute)a.feedMinute=Math.round(job.start*1440);a.taskId=tasks.find(t=>t.routeStepId===route['路线工序编号']&&t.start===job.start&&t.orderId===need)?.id;}if(!okay)break;at=job.end;prev=job.last;
  }
  if(!okay)return {ok:false};allocations.push({need,materialId:id,supplyId:'production:'+callId,quantity:outputQuantity,unit:'千克',exactQuantity:exact(outputQuantity),feedDay:isMinute?Math.floor(at):Math.ceil(at),...(isMinute?{feedMinute:Math.round(at*1440)}:{}),conditional:true,kind:'本次制造产出',consumer,source:{taskId:prev,productId:id,productionId:callId}});return {ok:true,ready:at,task:prev};
 }
 // WIP is conditional and has its own remaining operations/materials. Never reissue historical ingredients.
 function continueWip(w){pendingWips.delete(w.id);const beforeTasks=tasks.length,beforeAlloc=allocations.length,beforeOcc=occupancy.length,beforeLots=lots.map(l=>l.used),beforePlans=replenishmentPlans.length,beforeShortages=shortages.length,beforeDaily=new Map(daily);const record=rows(d,'期初在制').find(r=>r['在制批次编号']===w.id);if(!record)return;
  if(!isMinute&&!d.parameterPrecedence){const occupied={start:Math.max(start,w.current_occupancy_day_interval[0]),end:w.current_occupancy_day_interval[1]};if(occupied.end>occupied.start)occupancy.push({...occupied,resource:w.resource,crew:w.remaining_labor_pool,people:Number(w.remaining_labor_count),tools:(d.mapping.tool_pools[w.remaining_tool_type]||[]).slice(0,Number(w.remaining_tool_count)),taskId:w.id});}
  const qty=Number(record['预计合格产出']);let okay=true,at=isMinute?Math.max(start,w.current_occupancy_minute_interval[1]/1440,urgent?urgent.effectiveMinute/1440:start):Math.max(start,Number(record['预计完工日']),urgent?urgent.effectiveDay:start),last='';
  for(const rid of w.remaining_route_steps.filter(rid=>!isMinute||rid!==w.current_route_step)){const route=routes.find(r=>r['路线工序编号']===rid);if(!route){okay=false;break;}
   const retained=tasks.filter(t=>seedIds.has(t.id)&&t.productionId===w.id&&t.routeStepId===rid);if(retained.reduce((n,t)=>n+t.quantity,0)>=qty-1e-6){at=Math.max(at,...retained.map(t=>t.end));last=retained.at(-1).id;continue;}const routeQuantity=Math.max(0,qty-retained.reduce((n,t)=>n+t.quantity,0));if(retained.length){at=Math.max(at,...retained.map(t=>t.end));last=retained.at(-1).id;}
   const feedStart=allocations.length;
   for(const bid of w.remaining_material_bom_ids.filter(id=>d.mapping.feed_mappings.some(f=>f.bom_id===id&&f.route_step_id===rid))){const b=rows(d,'物料清单').find(b=>b['用量关系编号']===bid),amount=number(workbookNeed(b,routeQuantity)),from=allocations.length,child=produce(b['子项编号'],amount,isMinute?at:Math.floor(at),w.id,0,w.id);for(const a of allocations.slice(from).filter(a=>a.consumer===w.id&&a.materialId===b['子项编号'])){a.bomId=bid;a.kind='WIP剩余待投';}if(!child.ok)okay=false;else at=Math.max(at,child.ready);}
   if(!okay)break;const job=resourceJobs(route,routeQuantity,at,last,w.id,w.product,w.id);if(!job){okay=false;break;}
   if(!isMinute&&maximumWaitExceeded(route,job,tasks.find(t=>t.id===last)||{routeStepId:w.current_route_step,end:w.current_occupancy_day_interval[1]},w.id)){okay=false;break;}
   for(const a of allocations.slice(feedStart).filter(a=>a.consumer===w.id)){const l=feedSupply(a);a.feedDay=isMinute?Math.floor(job.start):job.start;if(isMinute)a.feedMinute=Math.round(job.start*1440);a.taskId=tasks.find(t=>t.productionId===w.id&&t.routeStepId===rid&&t.start===job.start)?.id;if(!l||l.ready>(isMinute?job.start:Math.floor(job.start))||(isMinute?job.start:Math.floor(job.start))>=l.expiry)okay=false;}
   if(!okay)break;at=job.end;last=job.last;
  }
  if(okay)lots.push({id:'wip:'+w.id,material:w.product,quantity:qty,used:urgent?allocations.filter(a=>a.supplyId==='wip:'+w.id).reduce((n,a)=>n+a.quantity,0):0,ready:isMinute?Math.max(at,w.releaseMinute/1440):Math.max(Math.ceil(at),Number(record['预计放行日'])),expiry:(isMinute?at:Math.ceil(at))+Number(mats.get(w.product)['保质天数']),quality:true,conditional:true,source:{sheet:'期初在制',row:record._row,remainingMapping:d.mapping.version}});
  else {tasks.length=beforeTasks;allocations.length=beforeAlloc;occupancy.length=beforeOcc;replenishmentPlans.length=beforePlans;shortages.splice(beforeShortages,shortages.length-beforeShortages,...shortages.slice(beforeShortages).filter(s=>s.classification!=='planned_replenishment'));lots.length=beforeLots.length;lots.forEach((l,i)=>l.used=beforeLots[i]);daily.clear();for(const [k,v]of beforeDaily)daily.set(k,v);findings.push({code:'WIP_REMAINING',message:'在制剩余资源或待投物料无法满足，未计入供给',need:w.id,sheet:'期初在制',row:record._row,field:'预计完工日',evidence:{quantity:qty,unit:'千克',resource:w.resource,remainingRouteSteps:w.remaining_route_steps,remainingMaterialIds:w.remaining_material_bom_ids}});}
 }
 for(const w of d.mapping.wip_remaining){
  if(urgent)pendingWips.set(w.id,w);
  else if(!retained)continueWip(w);
  else if(!retained.wipFailures.has(w.id)){
   const record=rows(d,'期初在制').find(r=>r['在制批次编号']===w.id);
   if(!record)continue;
   const at=Math.max(start,w.current_occupancy_minute_interval[1]/1440,...tasks.filter(t=>t.productionId===w.id).map(t=>t.end));
   const id='wip:'+w.id;
   lots.push({id,material:w.product,quantity:Number(record['预计合格产出']),used:retained.balances.get(id)??0,
    ready:Math.max(at,w.releaseMinute/1440),expiry:at+Number(mats.get(w.product)['保质天数']),
    quality:true,conditional:true,source:{sheet:'期初在制',row:record._row,remainingMapping:d.mapping.version}});
  }
 }
 const selected=rows(d,'每日需求').filter(r=>(d.dailyContext||Number(r['需求日'])>=start)&&Number(r['需求日'])<end&&(!selection.demandIds||selection.demandIds.includes(r['需求编号'])));
 const demands=urgentDemandOrder(d,orderOptimizationDemands(selected,strategy)),results=[];
 const deliveryTrial=recovery?.deliveryTrial;
 const allowedLateness=id=>deliveryTrial?.limits.get(id)??selection.maxLateDays;
 function demandAttempt(){
  const before={tasks:tasks.length,allocations:allocations.length,occupancy:occupancy.length,findings:findings.length,shortages:shortages.length,suggestions:suggestions.length,replenishments:replenishmentPlans.length,materialRecovery:materialRecovery.length,lots:lots.map(l=>l.used),daily:new Map(daily),groups:new Set(usedGroups),pending:new Map(pendingWips)};
  const restore=()=>{tasks.length=before.tasks;allocations.length=before.allocations;occupancy.length=before.occupancy;findings.length=before.findings;shortages.length=before.shortages;suggestions.length=before.suggestions;replenishmentPlans.length=before.replenishments;lots.length=before.lots.length;lots.forEach((l,i)=>l.used=before.lots[i]);pendingWips.clear();for(const [k,v]of before.pending)pendingWips.set(k,v);daily.clear();for(const [k,v]of before.daily)daily.set(k,v);usedGroups.clear();for(const id of before.groups)usedGroups.add(id);};
  return {before,restore};
 }
 function initialShiftDays(target){
  if(deliveryTrial)return deliveryTrial.offsets.map(offset=>Math.floor(target)+offset).filter(day=>day>=start&&day<end);
  const {trialDays,workByDay}=recovery,lastShip=Math.floor(target);
  const dueFloor=Math.max(trialDays[0],Math.min(lastShip,end-1));
  return trialDays.toSorted((a,b)=>Math.max(0,a-lastShip)-Math.max(0,b-lastShip)||
   (workByDay.get(a)||0)-(workByDay.get(b)||0)||Math.abs(a-dueFloor)-Math.abs(b-dueFloor)||a-b).slice(0,3);
 }
 function recordShiftWork(from){
  if(recovery)for(const task of tasks.slice(from)){
   const day=Math.floor(task.start);
   recovery.workByDay.set(day,(recovery.workByDay.get(day)||0)+(task.durationMinutes??Math.round((task.end-task.start)*1440)));
  }
 }
 function scheduleDemand(r,lateRetry=false){
  const {before,restore}=demandAttempt();
  const qty=Number(r['需求千克']),c=customers.get(r['客户编号']),target=Number(r['按要求日最晚发运日']),earliest=Number(r['最早到货日'])-Number(c['运输天数']),need=r['需求编号'],completed=urgent?.completed[need]||0,fixedCoverage=urgent?allocations.filter(a=>a.need===need&&a.consumer===need&&a.materialId===r['成品编号']).reduce((n,a)=>n+a.quantity,0)-completed:0,net=Math.max(0,qty-completed-fixedCoverage);
  const dueDay=Number(r['最晚到货日']),transport=Number(c['运输天数']),maxLateDays=allowedLateness(need);
  const earliestShip=isMinute?earliest+boundary(d,'最早交付日内时点分钟',start)/1440:earliest;
  const arrivalFor=ready=>(isMinute?Math.floor:Math.ceil)(Math.max(earliestShip,ready))+transport;
  const exceedsLimit=arrival=>maxLateDays!==undefined&&arrival-dueDay>maxLateDays;
  const lateFinding=arrival=>({code:'DELIVERY_LATE_LIMIT',message:'候选到货超过本次允许最大逾期天数',need,sheet:'每日需求',row:r._row,field:'最晚到货日',evidence:{kind:'delivery-late-limit',timeUnit:'day',dueDay,arrivalDay:arrival,lateDays:arrival-dueDay,maxLateDays}});
  if(fixedCoverage<0||completed+fixedCoverage>qty+1e-6)throw Error('完成/锁定供给超过需求或缺少实际来源 '+need);
  const attempt=amount=>{
   const productionTarget=deliveryTrial?.limits.has(need)?planningFloor:target;
   const result=amount>1e-9?produce(r['成品编号'],amount,Math.max(start,productionTarget,urgent?(isMinute?urgent.effectiveMinute/1440:urgent.effectiveDay):start),need):{ok:true,ready:urgent?Math.max(isMinute?urgent.observationMinute/1440:start,...allocations.filter(a=>a.need===need&&a.consumer===need).map(a=>isMinute?a.feedMinute/1440:a.feedDay)):start,task:''};
   if(result.ok&&tasks.slice(before.tasks).some(t=>t.productId===r['成品编号'])&&Math.max(earliest,result.ready)+Number(c['运输天数'])+Number(r['到货剩余保质天数'])>result.ready+Number(mats.get(r['成品编号'])['保质天数'])){result.ok=false;findings.push({code:'DELIVERY_SHELF',message:'到货剩余保质期不足，候选已撤销',need,sheet:'每日需求',row:r._row,field:'到货剩余保质天数',evidence:{kind:'delivery-shelf',timeUnit:'day',ready:result.ready,earliestShip:earliest,transportDays:Number(c['运输天数']),remainingShelfDays:Number(r['到货剩余保质天数']),shelfDays:Number(mats.get(r['成品编号'])['保质天数']),requiredExpiry:Math.max(earliest,result.ready)+Number(c['运输天数'])+Number(r['到货剩余保质天数']),expiry:result.ready+Number(mats.get(r['成品编号'])['保质天数'])}});}
   if(result.ok&&amount>1e-9&&maxLateDays!==undefined){
    const arrival=arrivalFor(result.ready);
    if(exceedsLimit(arrival)){result.ok=false;findings.push(lateFinding(arrival));}
   }
   return result;
  };
  const expiryAttempt=(amount,floor=start)=>{planningFloor=floor;materialFloors.clear();routeFloors.clear();let outcome,attempts=0;const adjustments=[];
   for(let retry=0;retry<16;retry++){
    if(retry)restore();attempts++;outcome=attempt(amount);if(outcome.ok||retry===15)break;
    const failures=findings.slice(before.findings),feeds=failures.filter(f=>f.code==='MATERIAL_AT_ACTUAL_FEED'&&f.materialId&&f.evidence?.actualFeed>=f.evidence?.expiry),shelf=failures.find(f=>f.code==='DELIVERY_SHELF'&&f.evidence?.ready<f.evidence?.earliestShip&&f.evidence?.shelfDays>=f.evidence?.transportDays+f.evidence?.remainingShelfDays);
    let changed=false;
    // Move the affected supply, not every operation in the parent demand.
    // A global shift can preserve the same manufacture-to-feed expiry gap.
    for(const feed of feeds){const e=feed.evidence,scale=e.timeUnit==='minute'?1440:1,from=Math.max(planningFloor,materialFloors.get(feed.materialId)??start),next=e.supplyId?.startsWith('production:')?from+(e.actualFeed-e.expiry)/scale+1/1440:e.actualFeed/scale;
     if(!Number.isFinite(next)||next<=from+1e-9||next>=end)continue;
     materialFloors.set(feed.materialId,next);adjustments.push({materialId:feed.materialId,kind:e.supplyId?.startsWith('production:')?'reschedule_manufacture':'reselect_or_replenish',fromDay:from,toDay:next,rejectedSupplyId:e.supplyId,actualFeedDay:e.actualFeed/scale,expiryDay:e.expiry/scale});changed=true;
    }
    // A manufactured ingredient may itself need its preceding operation moved
    // closer to a busy downstream resource. Keep the configured wait limit and
    // all protected/actual tasks; only retry a new intermediate operation.
    for(const failure of failures.filter(f=>f.code==='MAX_WAIT'&&f.evidence?.timeUnit==='day')){
     const route=routes.find(r=>r['路线工序编号']===failure.routeStepId),product=route?.['成品编号'];
     if(!product||!rows(d,'物料清单').some(b=>b['子项编号']===product))continue;
     const previous=tasks.find(t=>t.id===failure.evidence.predecessorTaskId&&t.orderId===need&&t.productId===product);
     if(!previous||seedIds.has(previous.id))continue;
     const extra=failure.evidence.comparedWait-(failure.evidence.effectiveMaxWaitMinutes??dayMaxWaitMinutes(failure.evidence.maxWait))/1440,from=Math.max(previous.start,routeFloors.get(previous.routeStepId)??start),next=from+extra+1/1440;
     if(!(extra>0)||!Number.isFinite(next)||next>=end)continue;
     routeFloors.set(previous.routeStepId,next);adjustments.push({materialId:product,routeStepId:previous.routeStepId,kind:'reschedule_predecessor',fromDay:from,toDay:next,rejectedTaskId:previous.id,effectiveMaxWaitMinutes:failure.evidence.effectiveMaxWaitMinutes??dayMaxWaitMinutes(failure.evidence.maxWait)});changed=true;
    }
    if(changed)continue;
    let next;
    if(shelf)next=planningFloor+shelf.evidence.requiredExpiry-shelf.evidence.expiry+1/1440;
    if(!Number.isFinite(next)||next<=planningFloor+1e-9||next>=end)break;planningFloor=next;
   }if(adjustments.length)materialRecovery.push({need,quantity:amount,unit:'千克',attempts,status:outcome.ok?'candidate_feasible':'candidate_rejected',adjustments});return outcome;
  };
  function tryLaterShifts(){
   if(deliveryTrial&&!deliveryTrial.limits.has(need))return {ok:false};
   const {deadline,extended}=recovery,lastShip=Math.floor(target);
   let candidates;
   if(lateRetry){
    const tried=extended.tried.get(need),available=extended.days.filter(day=>day>lastShip&&!tried?.has(day));
    // Try modest lateness first, then give the extended dates their own candidates.
    const close=available.filter(day=>day<=lastShip+5);
    const later=available.filter(day=>day>lastShip+5&&day>=extended.from);
    const unused=available.filter(day=>day>lastShip+5&&day<extended.from);
    candidates=[...close,...later,...unused];
   }else{
    candidates=initialShiftDays(target);
    if(extended)extended.tried.set(need,new Set(candidates));
   }
   let outcome;
   for(const day of candidates){
    if(maxLateDays!==undefined&&exceedsLimit(arrivalFor(day)))continue;
    if(Date.now()>=deadline){recovery.budgetReached=true;break;}
    if(outcome)restore();
    if(lateRetry)extended.attempts++;else recovery.attempts++;
    outcome=expiryAttempt(net,day);
    if(outcome.ok)break;
   }
   if(outcome){if(lateRetry)extended.examined++;else recovery.examined++;return outcome;}
   if(maxLateDays!==undefined&&candidates.length&&candidates.every(day=>exceedsLimit(arrivalFor(day)))){
    findings.push(lateFinding(arrivalFor(Math.min(...candidates))));return {ok:false};
   }
   if(lateRetry)return {ok:false};
   findings.push({code:'BACKFILL_BUDGET',need,message:'本轮补排达到计算时限，该需求尚未试排',sheet:'每日需求',row:r._row,field:'需求编号'});
   return {ok:false};
  }
  let covered=net,result=recovery&&!recovery.held.has(need)?tryLaterShifts():expiryAttempt(net),rejected;
  if(lateRetry&&!result.ok){
   const late=findings.slice(before.findings).find(f=>f.code==='DELIVERY_LATE_LIMIT');
   restore();materialRecovery.length=before.materialRecovery;
   if(late&&!findings.some(f=>f.need===need&&f.code===late.code))findings.push(late);
   return undefined;
  }
  if(result.ok)recordShiftWork(before.tasks);
  if(!result.ok){
   rejected={findings:structuredClone(findings.slice(before.findings)),shortages:structuredClone(shortages.slice(before.shortages)),allocations:structuredClone(allocations.slice(before.allocations))};
   if(urgent){
    // Bounded feasible-prefix search is an implementation heuristic, not a new
    // business weight or a claim of global optimality. It never rounds boxes.
    const limits=rejected.shortages.map(s=>{const allocated=rejected.allocations.filter(a=>a.materialId===s.materialId&&a.need===need).reduce((n,a)=>n+a.quantity,0);return allocated+s.quantity>0?net*allocated/(allocated+s.quantity):net;});
    const upper=limits.length?Math.min(net,...limits):net/2;
    for(let part=0;part<8&&!result.ok;part++){restore();covered=upper/2**part;result=expiryAttempt(covered);}
    if(!result.ok){restore();covered=0;result=attempt(0);}
    const unplanned=net-covered;
    if(unplanned>1e-9){shortages.push({id:'SHORT-'+(++serial),need,materialId:r['成品编号'],quantity:unplanned,unit:'千克',needDay:target,source:{sheet:'每日需求',row:r._row},classification:'search_unplanned'});findings.push({code:'URGENT_REMAINING',need,message:'当前有限搜索尚未安排完整净需求；不代表业务必然无解',sheet:'每日需求',row:r._row,field:'需求箱数',evidence:{requestedKg:net,scheduledKg:covered,unplannedKg:unplanned,rejectedCandidate:rejected}});}
   }else{const errors=findings.slice(before.findings),missing=shortages.slice(before.shortages).map(s=>{if(s.classification!=='planned_replenishment')return s;const {replenishmentPlanId,classification,...uncovered}=s;return uncovered;}),advice=suggestions.slice(before.suggestions);restore();findings.push(...errors);shortages.push(...missing);suggestions.push(...advice);covered=0;}
  }
  const full=result.ok&&net-covered<1e-9,readyDay=result.ok&&covered+fixedCoverage>1e-9||net===0?Math.max(earliest,result.ready):null;
  const arrival=readyDay!==null?arrivalFor(result.ready):null;
  return {id:need,productId:r['成品编号'],quantity:qty,...(urgent?{completedQuantity:completed,scheduledQuantity:covered+fixedCoverage,unplannedQuantity:Math.max(0,net-covered),urgent:!!r._urgent,batchId:r._urgent?.batchId,deliveryCoverage:full?'full':'partial_or_none'}:{}),unit:'千克',status:full?'scheduled':'unplanned',readyDay,arrivalDay:arrival,latestArrivalDay:Number(r['最晚到货日']),lateDays:arrival!==null?Math.max(0,arrival-Number(r['最晚到货日'])):null,source:{sheet:'每日需求',row:r._row,cell:r._cells?.['需求箱数']}};
 }
 if(retained)recordShiftWork(0);
 const mergeBatches=structuredClone(retained?.batches??[]),demandQueue=new Map(retained?.results.map(r=>[r.id,r])),mergePools=new Map(),mergeCaps=new Map();
 const byDemand=recovery?.mergedBatches.length?new Map(demands.map(r=>[r['需求编号'],r])):null;
 const heldMerges=new Map((recovery?.mergedBatches||[]).map(batch=>[batch.demands[0].id,batch.demands.map(r=>byDemand.get(r.id))]));
 if(mergeDemands)for(const r of demands){
  const product=r['成品编号'],quantity=Number(r['需求千克']);
  if(!(quantity>0&&quantity<standardBatch)||mats.get(product)?.['物料来源']!=='制造'||deliveryTrial&&!deliveryTrial.limits.has(r['需求编号']))continue;
  if(!mergeCaps.has(product)){
   const ownRoutes=routes.filter(route=>route['成品编号']===product);
   const capacity=ownRoutes.length?Math.min(standardBatch,...ownRoutes.map(route=>{
    const group=route['设备组编号'],count=Number(route['每批工装套数']);
    const toolCapacity=count?Math.max(0,...(d.mapping.tool_pools[route['所需工装类型']]||[]).map(id=>{
     const tool=resources.find(r=>r['资源编号']===id);
     return Number(tool?.['可用数量'])>0?Number(tool['单次批量上限千克'])||0:0;
    }))*count:Infinity;
    return Math.min(toolCapacity,Math.max(0,...resources.filter(r=>r['资源类别']==='设备'&&r['资源组编号']===group&&Number(r['可用数量'])>0).map(r=>
     Math.min(Number(r['单次批量上限千克']),weightSharedResource(r)?Number(r['同时占位上限千克']):Infinity))));
   })):0;
   mergeCaps.set(product,capacity);
  }
  if(quantity>=mergeCaps.get(product))continue;
  const key=mergeKey(r);
  (mergePools.get(key)||mergePools.set(key,[]).get(key)).push(r);
 }
 function mergeDemandRows(anchor){
  const id=anchor['需求编号'];
  if(recovery?.held.has(id))return heldMerges.get(id)||[];
  const product=anchor['成品编号'],capacity=mergeCaps.get(product)??0,pool=mergePools.get(mergeKey(anchor));
  if(!pool||!pool.includes(anchor))return [];
  const members=[anchor];let quantity=Number(anchor['需求千克']);
  for(const row of pool){
   const need=row['需求编号'],amount=Number(row['需求千克']);
   if(need===id||demandQueue.has(need)||recovery?.held.has(need)||quantity+amount>capacity)continue;
   members.push(row);quantity+=amount;
  }
  return members;
 }
 function tryMergedDemand(members,floor){
  const anchor=members[0],lead=anchor['需求编号'],product=anchor['成品编号'],material=mats.get(product);
  const requests=members.map(row=>({row,id:row['需求编号'],quantity:Number(row['需求千克']),customer:customers.get(row['客户编号'])}));
  const quantity=requests.reduce((sum,r)=>sum+r.quantity,0),shelfMinutes=Number(material['保质天数'])*1440;
  const feasibleDelivery=(r,minute)=>{
   const {shipMinute,lateDays}=mergedDelivery(d,r.row,r.customer,minute,start);
   const maximum=allowedLateness(r.id);
   return shipMinute<minute+shelfMinutes&&shipMinute+(Number(r.customer['运输天数'])+Number(r.row['到货剩余保质天数']))*1440<=minute+shelfMinutes&&
    (maximum===undefined||lateDays<=maximum);
  };
  // Keep ordinary stock allocation ahead of a newly manufactured group.
  if(requests.some(r=>qualifiedLots(product,Math.max(floor,Number(r.row['按要求日最晚发运日'])),r.id,r.id).some(l=>l.quantity-l.used>=NUMBER_RESIDUAL)))return false;
  if(selection.maxLateDays!==undefined&&requests.some(r=>mergedDelivery(d,r.row,r.customer,floor*1440,start).lateDays>selection.maxLateDays))return false;
  const {before,restore}=demandAttempt(),batchId='MERGE-'+(++serial);
  planningFloor=floor;materialFloors.clear();routeFloors.clear();
  const outcome=manufacture(product,quantity,lead,0,batchId,lead,quantity,true);
  const readyMinute=Math.round(outcome.ready*1440);
  if(!outcome.ok||requests.some(r=>!feasibleDelivery(r,readyMinute))){restore();return false;}
  const template=allocations.pop(),demandIds=requests.map(r=>r.id);
  for(const task of tasks.slice(before.tasks))if(task.productionId===batchId)task.demandIds=demandIds;
  for(const {row,id,quantity,customer} of requests){
   const {shipMinute,readyDay,arrivalDay,lateDays}=mergedDelivery(d,row,customer,readyMinute,start);
   allocations.push({...template,need:id,consumer:id,quantity,exactQuantity:exact(quantity),feedMinute:shipMinute,feedDay:Math.floor(shipMinute/1440)});
   demandQueue.set(id,{id,productId:product,quantity,unit:'千克',status:'scheduled',readyDay,arrivalDay,lateDays,
    latestArrivalDay:Number(row['最晚到货日']),productionBatchId:batchId,source:{sheet:'每日需求',row:row._row,cell:row._cells?.['需求箱数']}});
  }
  mergeBatches.push({id:batchId,productId:product,quantity,demands:requests.map(({id,quantity})=>({id,quantity}))});
  recordShiftWork(before.tasks);
  return true;
 }
 for(const demand of demands){
  const need=demand['需求编号'];
  if(mergeDemands&&!demandQueue.has(need)){
   const members=mergeDemandRows(demand);
   if(members.length>1){
    const floors=recovery&&!recovery.held.has(need)?initialShiftDays(Number(demand['按要求日最晚发运日'])):[start];
    floors.some(floor=>(!recovery||recovery.held.has(need)||Date.now()<recovery.deadline)&&tryMergedDemand(members,floor));
   }
  }
  const result=demandQueue.get(need)??scheduleDemand(demand);
  if(mergeDemands)demandQueue.set(need,result);
  results.push(result);
 }
 if(recovery?.extended){
  const recovered=new Set(),diagnostics=[findings,shortages,suggestions,materialRecovery],lengths=diagnostics.map(records=>records.length);
  for(let i=0;i<results.length;i++){
   if(results[i].status!=='unplanned')continue;
   if(Date.now()>=recovery.deadline){recovery.budgetReached=true;break;}
   const retried=scheduleDemand(demands[i],true);
   if(retried){results[i]=retried;recovered.add(retried.id);}
  }
  recovery.extended.added=recovered.size;
  recovery.extended.withinFiveDays=results.filter(r=>recovered.has(r.id)&&r.lateDays>0&&r.lateDays<=5).length;
  if(recovered.size)for(const [i,records] of diagnostics.entries()){
   const previous=records.slice(0,lengths[i]).filter(record=>!recovered.has(record.need));
   records.splice(0,lengths[i],...previous);
  }
 }
 planningFloor=start;materialFloors.clear();routeFloors.clear();if(urgent)for(const w of [...pendingWips.values()])continueWip(w);
 // Rebuild physical gaps from final conditional allocations, including MOQ surplus reuse.
 for(let i=shortages.length-1;i>=0;i--)if(shortages[i].classification==='planned_replenishment')shortages.splice(i,1);
 const pendingGaps=new Map();for(const a of allocations.filter(a=>a.supplyId.startsWith('replenishment:'))){const key=a.need+'|'+a.materialId;let gap=pendingGaps.get(key);if(!gap){gap={id:'PENDING-GAP-'+(++serial),need:a.need,materialId:a.materialId,quantity:0,unit:a.unit,needDay:a.feedMinute!==undefined?a.feedMinute/1440:a.feedDay,classification:'planned_replenishment',replenishmentPlanIds:[]};pendingGaps.set(key,gap);}gap.quantity+=a.quantity;gap.needDay=Math.min(gap.needDay,a.feedMinute!==undefined?a.feedMinute/1440:a.feedDay);if(!gap.replenishmentPlanIds.includes(a.supplyId.slice(14)))gap.replenishmentPlanIds.push(a.supplyId.slice(14));}shortages.push(...pendingGaps.values());
 const totalKg=strategy===undefined?results.reduce((n,r)=>n+r.quantity,0):selected.reduce((n,r)=>n+Number(r['需求千克']),0);
 const plan={materialPolicy:MATERIAL_POLICY,materialRecoveryPolicy:MATERIAL_RECOVERY_POLICY,materialRecovery,replenishmentPlans,profile:PROFILE,timeUnit:isMinute?'minute':'day',...(!isMinute?{waitingContract:DAY_WAIT_CONTRACT}:{}),dayZero:'2026-10-31',minuteOrigin:isMinute?MINUTE_ORIGIN:'2026-11-02T08:00:00+08:00',conditions:{...selection,startDay:start,endDay:end,currentDay:current,interval:'[start,end)'},tasks,findings,allocations,shortages,suggestions,demandResults:results,demandSummary:{records:demands.length,totalKg,scheduled:results.filter(r=>r.status==='scheduled').length,unplanned:results.filter(r=>r.status==='unplanned').length},source:{datasetId:d.id,version:d.version,fileHash:d.fileHash,mappingHash:sourceIdentity.mappingHash,parameterHash:sourceIdentity.parameterHash,profile:PROFILE},checkScope:ready.supported,status:results.some(r=>r.status==='unplanned')||urgent&&findings.some(f=>f.code==='WIP_REMAINING')?'partial':'completed'};
 if(mergeDemands)plan.demandMerge={batches:mergeBatches};
 if(urgent)plan.urgentOrder={contract:urgent.contract,planId:urgent.planId,revision:urgent.revision,factsRevision:urgent.factsRevision,batchIds:urgent.batchIds,factsHash:urgent.factsHash,baseRunId:urgent.baseRunId,baseResultHash:urgent.baseResultHash,strategy:urgent.strategy,...(urgent.statusPolicy?{statusPolicy:urgent.statusPolicy.version,...urgent.statusVariant}:{})};
 if(isMinute){plan.engineIdentity=MINUTE_ENGINE;plan.datasetVersion=d.datasetVersion;plan.timezone=d.timezone;plan.occupations=occupancy.map(o=>({...o,start:Math.round(o.start*1440),end:Math.round(o.end*1440),route:undefined}));for(const t of tasks){t.start=t.startMinute;t.end=t.endMinute;t.duration=t.durationMinutes;t.startTime=minuteTime(t.start);t.endTime=minuteTime(t.end);}for(const a of allocations){a.feedMinute??=Math.round(a.feedDay*1440);a.feedDay=Math.floor(a.feedMinute/1440);}}
 plan.verification=verifyWorkbookPlan(d,plan);return plan;
}
export function verifyWorkbookPlan(d,plan) {
 const authority=d,policy=d.urgentOrder?.statusPolicy;
 if(policy&&!d.urgentOrder.statusVariant){
  try{
   if(plan.urgentOrder?.statusPolicy!==policy.version||(plan.urgentOrder.unlockedTaskIds||[]).length)throw Error('已锁定任务不能由候选解锁');
   d=statusVariant(d,plan.urgentOrder?.relaxedStartedTaskIds||[]);
  }catch(e){return {status:'problem',issues:[e.message]};}
 }
 if(plan.timeUnit==='minute')return verifyMinutePlan(d,plan);
 d=selectionDataset(d,plan.conditions);
 const issues=[...verifyReplenishments(d,plan),...deliveryLimitIssues(d,plan)],tasks=plan.tasks||[],resources=index(d,'设备与工装','资源编号'),crews=index(d,'班组资源','班组编号'),capacity=new Map(),calendar=index(d,'工厂日历','日序');
 // Only new results declare this check. Never reinterpret historical results.
 if(hasDayWaitContract(plan)){
  const routes=new Map([...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].map(r=>[r['路线工序编号'],r])),byId=new Map(tasks.map(t=>[t.id,t])),seedIds=new Set(d.urgentOrder?.seedTasks?.map(t=>t.id)||[]);
  for(const t of tasks){
   if(seedIds.has(t.id))continue; // Actual/protected baseline work is immutable.
   const wip=!t.predecessor&&(d.mapping?.wip_remaining||[]).find(w=>w.id===t.productionId),previous=byId.get(t.predecessor)||(wip?{productionId:wip.id,routeStepId:wip.current_route_step,end:wip.current_occupancy_day_interval[1]}:null),route=routes.get(t.routeStepId);
   if(!previous?.routeStepId||!route||previous.productionId!==t.productionId||previous.routeStepId===t.routeStepId)continue;
   const limit=dayMaxWaitMinutes(route['最大等待天数']);
   if(t.start-previous.end>limit/1440+1e-9)issues.push('工序最大等待超限 '+t.id+'（配置'+route['最大等待天数']+'天，实际允许'+limit+'分钟）');
  }
 }
 for(const r of d.mapping?.resources||[])if(!resources.has(r.id))resources.set(r.id,{'标准日产能千克':r.daily_kg,'单次批量上限千克':r.batch_kg});
 for(let i=0;i<tasks.length;i++){const t=tasks[i],r=resources.get(t.machine);if(!(t.end>t.start)||!r)issues.push('无效占用 '+t.id);if(t.quantity>Number(r?.['单次批量上限千克']))issues.push('超单批 '+t.id);if(tasks.slice(0,i).some(o=>o.machine===t.machine&&overlap(o,t)))issues.push('设备重叠 '+t.id);
  const previous=tasks.find(o=>o.id===t.predecessor);if(previous&&previous.end>t.start+1e-9)issues.push('前序未完成 '+t.id);
  const k=t.machine+'|'+Math.floor(t.start);capacity.set(k,(capacity.get(k)||0)+t.quantity);
  const crew=crews.get(t.crew);if((d.parameterContract||d.scenarioConditions?.timeUnit==='day')&&crew){const day=Math.floor(t.start),ratio=parameterDayRatio(d,calendar.get(String(day)),crew,day),used=tasks.filter(o=>o.machine===t.machine&&o.crew===t.crew&&Math.floor(o.start)===day).reduce((n,o)=>n+o.quantity,0);if(!(dayResourceCapacity(d,r,crew,calendar.get(String(day)),day).total>0)||used>dayResourceCapacity(d,r,crew,calendar.get(String(day)),day).total+1e-7)issues.push('工厂/班组日历容量超限 '+t.id);}
  if(d.scenarioConditions?.timeUnit==='day'&&!d.urgentOrder?.seedTasks.some(s=>s.id===t.id)){const day=Math.floor(t.start),cap=dayResourceCapacity(d,r,crew,calendar.get(String(day)),day),ids=t.source?.scenarioExtraConditionIds||[],applied=cap.extras.filter(o=>ids.includes(o.id));if(ids.length&&(applied.length!==new Set(ids).size||applied.some(o=>t.people>o.people||t.tools.some(id=>!o.tools.includes(id)))))issues.push('额外日产能配套人员/工装不足 '+t.id);if(!ids.length&&tasks.filter(o=>o.machine===t.machine&&o.crew===t.crew&&Math.floor(o.start)===day&&!o.source?.scenarioExtraConditionIds?.length).reduce((n,o)=>n+o.quantity,0)>cap.regular+1e-7)issues.push('未配套额外产能的常规投产量超限 '+t.id);}
  for(const point of [t.start,...tasks.filter(o=>o.crew===t.crew&&overlap(o,t)).map(o=>o.start).filter(n=>n>=t.start&&n<t.end),...dayCrewPoints(d,crew,t.start,t.end)])if(tasks.filter(o=>o.crew===t.crew&&o.start<=point&&point<o.end).reduce((n,o)=>n+o.people,0)>dayCrewCapacity(d,crew,point))issues.push('人员超占 '+t.id);
  if(d.parameterContract&&(r?.['可用数量']!==undefined&&!(Number(r['可用数量'])>0)||t.tools?.some(id=>!(Number(resources.get(id)?.['可用数量'])>0))))issues.push('已采用资源数量为零或未知 '+t.id);
  if(d.parameterContract&&t.tools?.some(id=>{const cap=Number(resources.get(id)?.['单次批量上限千克']);return cap>0&&t.quantity>cap*t.tools.length+1e-9;}))issues.push('工装批容量超限 '+t.id);
  if(tasks.some(o=>o!==t&&overlap(o,t)&&o.tools.some(tool=>t.tools.includes(tool))))issues.push('工装重叠 '+t.id);
  if(rows(d,'停机安排').some(s=>Number(s['可知日'])<=(d.urgentOrder?.observationDay??plan.conditions.currentDay)&&s['资源编号']===t.machine&&overlap(t,{start:Number(s['开始日']),end:Number(s['结束日'])})))issues.push('停机占用 '+t.id);
 }
 for(const [k,used]of capacity){const [id,day]=k.split('|'),c=calendar.get(day),r=resources.get(id);if(!c){issues.push('任务日期缺少工厂日历 '+k);continue;}if(used>Number(r['标准日产能千克'])*Number(d.parameterContract?c['生产班次数']:c['日产能分子'])/Number(c['日产能分母'])+(d.scenarioConditions?.timeUnit==='day'?(d.scenarioConditions.overtime||[]).filter(o=>o.resource===id&&o.start<=Number(day)&&Number(day)<o.end).reduce((n,o)=>n+o.capacityKg,0):0)+1e-7)issues.push('超日产能 '+k);}
 const ids=new Set();for(const r of plan.demandResults||[]){if(ids.has(r.id))issues.push('重复需求 '+r.id);ids.add(r.id);}
 const selected=rows(d,'每日需求').filter(r=>(d.dailyContext||Number(r['需求日'])>=plan.conditions.startDay)&&Number(r['需求日'])<plan.conditions.endDay&&(!plan.conditions.demandIds||plan.conditions.demandIds.includes(r['需求编号'])));if(!selected.length||selected.length!==ids.size||selected.some(r=>!ids.has(r['需求编号'])))issues.push('需求覆盖不守恒');
 for(const r of plan.demandResults||[]){const source=selected.find(s=>s['需求编号']===r.id);if(!source||r.productId!==source['成品编号']||r.unit!=='千克'||!Number.isFinite(r.quantity)||r.quantity!==Number(source['需求千克'])||!['scheduled','unplanned'].includes(r.status))issues.push('需求身份/数量/状态不符 '+r.id);}
 const summary=plan.demandSummary,scheduled=(plan.demandResults||[]).filter(r=>r.status==='scheduled').length;
 if(!summary||summary.records!==selected.length||summary.totalKg!==selected.reduce((n,r)=>n+Number(r['需求千克']),0)||summary.scheduled!==scheduled||summary.unplanned!==selected.length-scheduled)issues.push('需求汇总与冻结源不符');
 if(plan.timeUnit!=='day'||plan.dayZero!=='2026-10-31'||plan.minuteOrigin!=='2026-11-02T08:00:00+08:00')issues.push('时间单位或原点不符');
 for(const t of tasks)if(![t.start,t.end,t.quantity,t.people].every(Number.isFinite)||!(t.quantity>0||t.quantity===0&&d.urgentOrder?.seedTasks.some(s=>s.id===t.id&&s.executionPrefix&&s.quantity===0))||!(t.people>0)||!crews.has(t.crew)||!Array.isArray(t.tools)||new Set(t.tools).size!==t.tools.length||t.start<plan.conditions.startDay||t.end>plan.conditions.endDay||t.startMinute!==dayMinute(t.start)||t.endMinute!==dayMinute(t.end))issues.push('任务数量/资源/时间单位不符 '+t.id);
 // Independent check includes locked WIP occupations even if no continuation
 // task was feasible. These are original physical reservations, not new supply.
 const locks=(d.parameterPrecedence?d.mapping.wip_remaining||[]:[]).map(w=>({id:w.id,start:Math.max(plan.conditions.startDay,w.current_occupancy_day_interval[0]),end:w.current_occupancy_day_interval[1],resource:w.resource,crew:w.remaining_labor_pool,people:Number(w.remaining_labor_count),tools:(d.mapping.tool_pools[w.remaining_tool_type]||[]).slice(0,Number(w.remaining_tool_count))})).filter(w=>w.end>w.start);
 for(const t of tasks){const shared=locks.filter(w=>w.id!==t.productionId&&overlap(t,w));if(shared.some(w=>w.resource===t.machine||w.tools.some(id=>t.tools.includes(id))))issues.push('已执行WIP物理锁定冲突 '+t.id);const points=[t.start,...dayCrewPoints(d,crews.get(t.crew),t.start,t.end),...shared.map(w=>w.start).filter(x=>t.start<=x&&x<t.end)];for(const at of points){const used=tasks.filter(x=>x.crew===t.crew&&x.start<=at&&at<x.end).reduce((n,x)=>n+x.people,0)+locks.filter(w=>w.crew===t.crew&&w.start<=at&&at<w.end&&w.id!==t.productionId).reduce((n,w)=>n+w.people,0);if(used>dayCrewCapacity(d,crews.get(t.crew),at))issues.push('已执行WIP人员锁定超占 '+t.id);}}
 const usage=new Map();for(const a of plan.allocations||[]){const total=(usage.get(a.supplyId)||0)+a.quantity;usage.set(a.supplyId,total);if(!(a.quantity>=0)||!Number.isFinite(a.quantity))issues.push('无效物料数量 '+a.supplyId);
  const [kind,id]=a.supplyId.split(':');let capacity,ready,expiry,quality=true;
  if(kind==='inventory'){const lot=rows(d,'期初库存').find(r=>r['库存批次编号']===id);if(!lot){issues.push('不存在的库存身份 '+id);continue;}if(a.materialId!==lot['物料编号'])issues.push('库存物料身份不符 '+id);capacity=Number(lot['当前数量'])-Number(lot['期初已占用量']);ready=Number(lot['放行日']);expiry=Number(lot['到期日']);quality=checkedStockQuality(lot);}
  else if(kind==='transit'){const lot=rows(d,'既有采购在途').find(r=>r['在途记录编号']===id);if(!lot){issues.push('不存在的在途身份 '+id);continue;}if(a.materialId!==lot['物料编号'])issues.push('在途物料身份不符 '+id);const s=rows(d,'供应商与供货条件').find(s=>s['供货关系编号']===lot['供货关系编号']);capacity=checkedPurchaseSource(lot).capacity;ready=Math.max(Number(lot['预计放行日']),Number(lot['约定到货日'])+Number(s['检验天数']));expiry=Number(lot['预计到期日']);quality=checkedPurchaseSource(lot).quality;if(!a.conditional)issues.push('在途冒充实物 '+id);}
  else if(kind==='draft'){const lot=(d.drafts||[]).find(r=>r.id===id);if(!lot||lot.status!=='adopted'){issues.push('未采用草稿供给 '+id);continue;}if(a.materialId!==lot.materialId)issues.push('草稿物料身份不符 '+id);capacity=lot.quantity;ready=lot.availableDay;expiry=lot.expiryDay;if(!a.conditional)issues.push('草稿冒充实物 '+id);}
  else if(kind==='replenishment'){const lot=(plan.replenishmentPlans||[]).find(r=>r.id===id);if(!lot){issues.push('补料计划不存在 '+id);continue;}capacity=lot.quantity;ready=lot.availableMinute/1440;expiry=lot.expiryMinute/1440;if(!a.conditional)issues.push('补料计划冒充实物 '+id);}
  else if(kind==='production'){const final=tasks.find(t=>t.id===a.source.taskId);if(!final||final.productId!==a.materialId){issues.push('制造来源不存在 '+id);continue;}const outputs=tasks.filter(t=>t.productionId===final.productionId&&t.routeStepId===final.routeStepId);capacity=outputs.reduce((n,t)=>n+t.quantity,0);ready=Math.max(...outputs.map(t=>t.end));expiry=ready+Number(rows(d,'物料主数据').find(m=>m['物料编号']===a.materialId)['保质天数']);if(a.executionConsumed&&d.urgentOrder?.statusPolicy){const policy=d.urgentOrder.statusPolicy,original=policy.baselineTasks.filter(t=>t.productionId===final.productionId&&t.routeStepId===final.routeStepId),actualQty=original.reduce((n,t)=>{const f=policy.facts.tasks.find(f=>f.id===t.id);return n+(f?.status==='completed'?f.quantity:f?.executedQuantity||0);},0),consumed=(plan.allocations||[]).filter(x=>x.supplyId===a.supplyId&&x.executionConsumed).reduce((n,x)=>n+x.quantity,0);if(consumed>actualQty+1e-6)issues.push('实际制造供给超过已完成工序量 '+id);ready=Math.floor(Math.min(...original.map(t=>t.start)));expiry=ready+Number(rows(d,'物料主数据').find(m=>m['物料编号']===a.materialId)['保质天数']);}}
  else if(kind==='wip'){if(!a.conditional)issues.push('WIP冒充实物 '+id);const w=rows(d,'期初在制').find(w=>w['在制批次编号']===id),mapping=d.mapping.wip_remaining.find(w=>w.id===id);if(!w||!mapping||!mapping.remaining_route_steps.every(rid=>tasks.some(t=>t.orderId===id&&t.routeStepId===rid))){issues.push('WIP未完成剩余工序 '+id);continue;}if(a.materialId!==w['成品编号'])issues.push('WIP物料身份不符 '+id);capacity=Number(w['预计合格产出']);ready=Math.max(Number(w['预计放行日']),...tasks.filter(t=>t.orderId===id).map(t=>Math.ceil(t.end)));expiry=Math.max(...tasks.filter(t=>t.orderId===id).map(t=>Math.ceil(t.end)))+Number(rows(d,'物料主数据').find(m=>m['物料编号']===a.materialId)['保质天数']);}
  else {issues.push('未知供给身份 '+a.supplyId);continue;}
  if(!quality||!(ready<=a.feedDay+1e-8)||!(a.feedDay<expiry)||total>capacity+1e-6)issues.push('供给资格/余额错误 '+a.supplyId);
 }
 for(const w of d.mapping.wip_remaining||[]){const source=rows(d,'期初在制').find(r=>r['在制批次编号']===w.id);if(!source||!tasks.some(t=>t.productionId===w.id))continue;
  for(const bid of w.remaining_material_bom_ids){const b=rows(d,'物料清单').find(b=>b['用量关系编号']===bid);if(!b){issues.push('WIP待投来源缺失 '+w.id);continue;}const expected=number(workbookNeed(b,Number(source['预计合格产出']))),actual=(plan.allocations||[]).filter(a=>a.consumer===w.id&&(a.bomId?a.bomId===bid:a.materialId===b['子项编号'])&&a.kind==='WIP剩余待投').reduce((n,a)=>n+a.quantity,0);if(Math.abs(expected-actual)>1e-6)issues.push('WIP待投数量不守恒 '+w.id+'/'+bid);}
 }
 const groups=new Map();for(const t of tasks){const key=t.productionId+'|'+t.routeStepId;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(t);}
 for(const [consumer,group]of groups){const first=group[0];if(d.mapping.wip_remaining.some(w=>w.id===first.productionId))continue;const qty=group.reduce((n,t)=>n+t.quantity,0),day=Math.floor(Math.min(...group.map(t=>t.start)));
  for(const f of d.mapping.feed_mappings.filter(f=>f.route_step_id===first.routeStepId)){const b=rows(d,'物料清单').find(b=>b['用量关系编号']===f.bom_id);if(!b||!(Number(b['生效日'])<=day&&day<Number(b['失效日'])))continue;const expected=Number(b['子项基准用量'])*qty/Number(b['父项基准产出千克']),need=b['数量单位']==='个'?Math.ceil(expected):expected,actual=(plan.allocations||[]).filter(a=>a.consumer===consumer&&a.materialId===b['子项编号']).reduce((n,a)=>n+a.quantity,0);const partialExecution=d.urgentOrder?.statusPolicy&&group.some(t=>t.executionPrefix),baseTarget=partialExecution?d.urgentOrder.baseGroups.find(g=>g.id===first.productionId)?.quantity:0,expectedMax=partialExecution?number(workbookNeed(b,baseTarget||qty)):need,consumed=(plan.allocations||[]).filter(a=>a.consumer===consumer&&a.materialId===b['子项编号']&&a.executionConsumed).reduce((n,a)=>n+a.quantity,0);if(Math.abs(need-actual)>1e-6&&!(partialExecution&&qty<baseTarget&&actual>=need-1e-6&&actual<=expectedMax+1e-6&&Math.abs(actual-consumed)<1e-6))issues.push('投料数量不守恒 '+consumer+'/'+b['子项编号']);}
 }
 issues.push(...verifyUrgent(d,plan));
 if(policy&&!authority.urgentOrder.statusVariant){
  if(plan.statusSearch?.startedChangedTaskIds&&hash(plan.statusSearch.startedChangedTaskIds)!==hash(changedTaskIds(policy,plan,'started')))issues.push('已开工调整计数与任务不符');
  for(const s of plan.statusSearch?.lockSuggestions||[])try{
   if(hash(s.result)!==s.resultHash||s.result.demandResults.some(r=>r.urgent&&(r.unplannedQuantity>1e-6||(r.lateDays||0)>0))||s.result.demandResults.filter(r=>!r.urgent).reduce((n,r)=>n+r.unplannedQuantity,0)>plan.demandResults.filter(r=>!r.urgent).reduce((n,r)=>n+r.unplannedQuantity,0)+1e-6)throw Error('建议未满足插单完整排入且原单未排量不增加的条件');
   const trial=statusVariant(authority,s.result.urgentOrder.relaxedStartedTaskIds,s.result.urgentOrder.unlockedTaskIds);
   if(hash(changedTaskIds(policy,s.result,'locked'))!==hash(s.taskIds)||verifyWorkbookPlan(trial,s.result).status!=='pass')throw Error('建议独立检查未通过');
  }catch{issues.push('锁定任务建议无有效试算支撑');}
 }

 return {status:issues.length?'problem':'pass',issues:[...new Set(issues)],scope:['设备/人员/工装有限占用','日产能','前序',...(hasDayWaitContract(plan)?['工序间最大等待（0天按4小时，含边界）']:[]),'可知日停机','完整需求身份','物料供给身份/质量/可用期/累计余额','按BOM投料数量守恒',...(plan.conditions?.maxLateDays!==undefined?['预计到货逾期上限']:[])],notChecked:[],inputHash:hash(authority)};
}
