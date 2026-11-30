import {rows} from './workbook-model.mjs';
import {minuteTime} from './workbook-minute.mjs';
import {capacityBlockerLabels as labels} from '../src/lib/workbook-explanations.mjs';
const findingReason={
 MAX_WAIT:'wait',MATERIAL_AT_ACTUAL_FEED:'material',DELIVERY_SHELF:'material',
 REPLENISHMENT_OUTSIDE_WINDOW:'window',DELIVERY_LATE_LIMIT:'late_limit'
};

export function optimizationBottlenecks(input,plan) {
 const routes=new Map([...rows(input,'工艺路线'),...(input.mapping?.sfRoutes||[])].map(r=>[r['路线工序编号'],r]));
 const unplanned=new Set(plan.demandResults.filter(r=>r.status==='unplanned').map(r=>r.id));
 const stages=new Map(),reasons=new Map(),legacy=new Set(),observed=new Set(),deferred=new Set();
 for(const finding of plan.findings||[]){
  const {need,code}=finding;
  if(!unplanned.has(need))continue;
  if(code==='BACKFILL_BUDGET'){deferred.add(need);observed.add(need);continue;}
  const e=finding.evidence||{},route=routes.get(finding.routeStepId);
  const reason=code==='FINITE_CAPACITY'?(Array.isArray(e.blockers)?e.blockers:[]):[findingReason[code]].filter(Boolean);
  if(code==='FINITE_CAPACITY'){
   const group=e.group??route?.['设备组编号'],operation=route?.['工序名称']??finding.routeStepId??'工序未记录';
   const key=JSON.stringify([operation,group]);
   if(!stages.has(key))stages.set(key,{operation,group,ids:new Set(),examples:new Set(),waitMinutes:new Set()});
   const stage=stages.get(key);
   stage.ids.add(need);
   if(stage.examples.size<3)stage.examples.add(need);
   const maxWait=route?.['最大等待分钟'];
   if(plan.timeUnit==='minute'&&Number(route?.['工序顺序'])>1&&maxWait!==undefined&&maxWait!==null&&maxWait!==''&&Number.isFinite(Number(maxWait))){
    stage.waitMinutes.add(Number(maxWait));
   }
   if(!reason.length)legacy.add(need);
   observed.add(need);
  }
  for(const id of reason){
   if(!Object.hasOwn(labels,id))continue;
   observed.add(need);
   if(!reasons.has(id))reasons.set(id,{id,label:labels[id],ids:new Set()});
   const record=reasons.get(id);
   record.ids.add(need);
   if(id==='wait'&&!record.example&&Number.isFinite(e.latestStartMinute)){
    record.example={demandId:need,latestStart:minuteTime(e.latestStartMinute,plan.minuteOrigin),
     ...(Number.isFinite(e.predecessorEndMinute)?{predecessorEnd:minuteTime(e.predecessorEndMinute,plan.minuteOrigin)}:{})};
   }
   if(id==='late_limit'&&!record.example&&Number.isFinite(e.lateDays)&&Number.isFinite(e.maxLateDays)){
    record.example={demandId:need,lateDays:e.lateDays,maxLateDays:e.maxLateDays};
   }
  }
 }
 for(const shortage of plan.shortages||[]){
  if(!unplanned.has(shortage.need)||['planned_replenishment','search_unplanned'].includes(shortage.classification))continue;
  if(!reasons.has('material'))reasons.set('material',{id:'material',label:'物料供给或效期',ids:new Set()});
  reasons.get('material').ids.add(shortage.need);
  observed.add(shortage.need);
 }
 const byCount=(a,b)=>b.count-a.count;
 const lateness=new Map();
 for(const demand of plan.demandResults){
  if(demand.status!=='scheduled'||!(demand.lateDays>0))continue;
  const days=demand.lateDays;
  if(!lateness.has(days))lateness.set(days,{days,count:0,kg:0,examples:[]});
  const row=lateness.get(days);
  row.count++;
  row.kg+=demand.quantity;
  if(row.examples.length<3)row.examples.push(demand.id);
 }
 return {
  lateness:[...lateness.values()].sort((a,b)=>a.days-b.days),
  unplanned:unplanned.size,legacyUnclassified:legacy.size,notRecorded:unplanned.size-observed.size,
  deferred:deferred.size,
  stages:[...stages.values()].map(({ids,examples,waitMinutes,...stage})=>({...stage,count:ids.size,examples:[...examples],
   waitMinutes:[...waitMinutes].sort((a,b)=>a-b)})).sort(byCount).slice(0,5),
  constraints:[...reasons.values()].map(({ids,...reason})=>({...reason,count:ids.size,examples:[...ids].slice(0,3)})).sort(byCount)
 };
}
