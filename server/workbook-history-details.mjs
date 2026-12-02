import {hash} from './workbook-model.mjs';
import {optimizationSignature} from './workbook-optimization.mjs';
import {minuteTime} from './workbook-minute.mjs';
import {workbookDateTime} from '../src/lib/workbook-dates.ts';

export function historyUserId(actor){
 if(typeof actor!=='string'||!actor.trim())return;
 return actor.slice(actor.lastIndexOf('#')+1)||undefined;
}
const unavailable=message=>({available:false,message});
const counts=plan=>({scheduled:plan.demandResults.filter(row=>row.status==='scheduled').length,
 late:plan.demandResults.filter(row=>row.status==='scheduled'&&row.lateDays>0).length});
function time(value,plan,minute=false){
 if(!Number.isFinite(value))return null;
 if(minute){if(!plan.minuteOrigin)return null;return minuteTime(value,plan.minuteOrigin)?.replaceAll('.','-')||null;}
 return plan.dayZero?workbookDateTime(value,plan.dayZero)||null:null;
}
function tasksByDemand(plan){
 const result=new Map();
 for(const task of plan.tasks||[])for(const id of task.demandIds||[task.orderId]){
  if(!result.has(id))result.set(id,[]);result.get(id).push(task);
 }
 return result;
}
function taskDetails(task,plan){
 const minute=plan.timeUnit==='minute';
 return {operation:task.label||task.operation||null,machine:task.machine||task.resource||null,crew:task.crew||null,
  start:time(minute?task.startMinute??task.start:task.start,plan,minute),end:time(minute?task.endMinute??task.end:task.end,plan,minute),
  quantity:task.quantity??null,people:task.people??null,tools:task.tools||[],
  cleaning:task.cleaning?{start:time(task.cleaning.start,plan,true),end:time(task.cleaning.end,plan,true)}:null};
}

// Reconstruct from immutable runs only. Never infer a missing run from the
// currently selected plan, or treat missing historical evidence as no change.
export function workbookHistoryDetails(beforeRun,afterRun,change,outcome){
 if(!beforeRun?.result||!afterRun?.result)return unavailable('该历史记录未保留完整的原计划与采用结果，无法还原逐项对照。');
 if(beforeRun.datasetId!==afterRun.datasetId||beforeRun.version!==afterRun.version||
  hash(beforeRun.result)!==beforeRun.resultHash||hash(afterRun.result)!==afterRun.resultHash)
  return unavailable('历史排程的来源或校验不一致，暂不能显示逐项对照。');
 const before=beforeRun.result,after=afterRun.result;
 if(!Array.isArray(before.demandResults)||!Array.isArray(after.demandResults))return unavailable('该历史版本未记录逐笔需求结果。');
 const beforeCounts=counts(before),afterCounts=counts(after);
 for(const [saved,actual] of [[change?.before,beforeCounts],[change?.after,afterCounts]])
  if(saved&&['scheduled','late'].some(key=>Number.isFinite(saved[key])&&saved[key]!==actual[key]))
   return unavailable('历史汇总与原始排程结果不一致，暂不能显示逐项对照。');
 const original=new Map(before.demandResults.map(row=>[row.id,row])),current=new Map(after.demandResults.map(row=>[row.id,row]));
 const oldTasks=tasksByDemand(before),newTasks=tasksByDemand(after),affected=new Map((outcome?.affectedDemands||[]).map(row=>[row.id,row]));
 const signature=tasks=>optimizationSignature({tasks:tasks||[],demandResults:[]});
 const describe=(row,plan)=>row?{status:row.status,lateDays:row.status==='scheduled'?row.lateDays??0:null,
  arrival:row.status==='scheduled'?time(row.arrivalMinute??row.arrivalDay,plan,Number.isFinite(row.arrivalMinute)):null}:null;
 const demands=[...new Set([...original.keys(),...current.keys()])].map(id=>{
  const a=original.get(id),b=current.get(id),impact=affected.get(id);
  return {id,productId:b?.productId||a?.productId||null,before:describe(a,before),after:describe(b,after),
   coverageChanged:a?.status!==b?.status||(a?.status==='scheduled'&&a?.lateDays>0)!==(b?.status==='scheduled'&&b?.lateDays>0),
   affected:!!impact,lostSchedule:!!impact&&impact.status==='unplanned',
   arrivalChanged:impact?.arrivalChanged??(a?.arrivalMinute??a?.arrivalDay)!==(b?.arrivalMinute??b?.arrivalDay),
   assignmentsChanged:impact?.assignmentsChanged??signature(oldTasks.get(id))!==signature(newTasks.get(id)),
   beforeTasks:(oldTasks.get(id)||[]).map(task=>taskDetails(task,before)),afterTasks:(newTasks.get(id)||[]).map(task=>taskDetails(task,after))};
 });
 return {available:true,before:beforeCounts,after:afterCounts,demands};
}
