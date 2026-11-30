import {calculateWorkbook} from './workbook-plan.mjs';
import {rows} from './workbook-model.mjs';
import {optimizationMetrics} from './workbook-optimization.mjs';

const orderIds = task => task.demandIds ?? [task.orderId];
const taskProtected = task => task.locked || ['locked','started','completed'].includes(task.executionStatus) ||
 ['已锁定','已开工','生产中','已完工'].includes(task.physicalStatus);

export function deliveryOptimizationMetrics(plan, baseline) {
 const metrics=optimizationMetrics(plan,baseline);
 return {...metrics,onTime:metrics.scheduled-metrics.late};
}

export function deliveryOptimizationChanges(before, after) {
 const next=new Map(after.demandResults.map(demand=>[demand.id,demand]));
 return before.demandResults.map(old=>{
  const result=next.get(old.id);
  return {id:old.id,latestArrivalDay:old.latestArrivalDay,before:old.arrivalDay,after:result.arrivalDay,
   beforeLate:old.lateDays,afterLate:result.lateDays};
 }).filter(change=>change.before!==change.after);
}

export function preservesDeliveryCoverage(before, after) {
 if(before.demandResults.length!==after.demandResults.length)return false;
 const next=new Map(after.demandResults.map(demand=>[demand.id,demand]));
 return next.size===before.demandResults.length&&before.demandResults.every(old=>{
  const result=next.get(old.id);
  return result&&result.status===old.status&&result.quantity===old.quantity&&
   (old.status!=='scheduled'||Number.isInteger(result.arrivalDay)&&result.arrivalDay<=old.arrivalDay);
 });
}

function groupsFor(plan, input, selection) {
 const results=new Map(plan.demandResults.map(demand=>[demand.id,demand]));
 const demands=new Map(rows(input,'每日需求').map(demand=>[demand['需求编号'],demand]));
 const batches=new Map((plan.demandMerge?.batches??[]).flatMap(batch=>
  batch.demands.map(demand=>[demand.id,batch.demands.map(member=>member.id)])));
 const tasks=Map.groupBy(plan.tasks,task=>task.orderId);
 const current=selection.currentMinute??selection.currentDay*1440;
 const groups=new Map();
 for(const result of plan.demandResults){
  if(result.status!=='scheduled'||!(result.lateDays>0))continue;
  const ids=batches.get(result.id)??[result.id],key=ids.join('|');
  if(groups.has(key)||ids.some(id=>!(results.get(id)?.lateDays>0)))continue;
  const work=ids.flatMap(id=>tasks.get(id)??[]);
  if(!work.length||work.some(task=>taskProtected(task)||task.start<current))continue;
  groups.set(key,{key,ids,work,machines:new Set(work.map(task=>task.machine)),
   due:Math.min(...ids.map(id=>Number(demands.get(id)?.['按要求日最晚发运日']))),
   late:ids.reduce((sum,id)=>sum+results.get(id).lateDays,0)});
 }
 return [...groups.values()];
}

function preservesCleaning(machineTasks, machineGroups, rules, release) {
 for(const [machine,tasks] of machineTasks){
  if(!tasks.some(task=>orderIds(task).some(id=>release.has(id))))continue;
  const kept=tasks.filter(task=>orderIds(task).every(id=>!release.has(id)));
  const byEnd=kept.toSorted((a,b)=>a.end-b.end);
  const byStart=kept.toSorted((a,b)=>(a.cleaning?.start??a.start)-(b.cleaning?.start??b.start));
  let index=0,previous;
  for(const task of byStart){
   while(index<byEnd.length&&byEnd[index].end<=(task.cleaning?.start??task.start)){
    if(!previous||byEnd[index].end>previous.end)previous=byEnd[index];
    index++;
   }
   const rule=previous&&rules.get(JSON.stringify([machineGroups.get(machine),previous.productId,task.productId]));
   if(task.cleaning){
    if(!rule||rule['清洗规则编号']!==task.cleaning.rule||previous.crew!==task.cleaning.crew)return false;
   }else if(previous&&(!rule||Number(rule['清洗分钟'])!==0))return false;
  }
 }
 return true;
}

function chooseNeighborhood(policy, groups, tried, canRelease, deadline) {
 const ranked=groups.toSorted((a,b)=>(policy.first==='late'?b.late-a.late:a.work.length-b.work.length)||
  b.late-a.late||a.due-b.due||a.key.localeCompare(b.key));
 for(const anchor of ranked){
  if(Date.now()>=deadline)return;
  const neighbors=policy.size===1?[]:ranked.filter(group=>group!==anchor&&
   [...group.machines].some(machine=>anchor.machines.has(machine))).sort((a,b)=>
   Math.abs(a.due-anchor.due)-Math.abs(b.due-anchor.due)).slice(0,8);
  const combinations=policy.size===1?[[]]:policy.size===2?neighbors.map(group=>[group]):
   neighbors.flatMap((group,index)=>neighbors.slice(index+1).map(other=>[group,other]));
  for(const combination of combinations){
   if(Date.now()>=deadline)return;
   const selected=[anchor,...combination],release=selected.flatMap(group=>group.ids),signature=release.toSorted().join('|');
   if(tried.has(signature))continue;
   tried.add(signature);
   if(canRelease(new Set(release)))return selected;
  }
 }
}

export function optimizeWorkbookTardiness({input,selection,baseline,budgetMs,report=()=>{}}) {
 const policies=[
  {label:'少工序订单提前',size:1,first:'work',offsets:[-1,0,-2,-3,-4,1,2,3],weight:3},
  {label:'高逾期订单提前',size:1,first:'late',offsets:[0,-1,-2,-3,-4,1,2,3],weight:3},
  {label:'共享设备双组重排',size:2,first:'work',offsets:[-1,0,-2,1,-3,2,-4,3],weight:2},
  {label:'共享设备三组重排',size:3,first:'work',offsets:[0,-1,-2,1,-3,2,-4,3],weight:2}
 ];
 const machineGroups=new Map(rows(input,'设备与工装').map(resource=>[resource['资源编号'],resource['资源组编号']]));
 const rules=new Map(rows(input,'换型清洗').map(rule=>[JSON.stringify([rule['设备组编号'],rule['前产品编号'],rule['后产品编号']]),rule]));
 const started=Date.now(),deadline=started+budgetMs,trace=[],tried=new Set();
 const before=deliveryOptimizationMetrics(baseline),improvements=[before.lateDays];
 let best=baseline,after=before,stop='no_neighborhood';
 while(deadline-Date.now()>9000&&after.lateDays>0){
  const groups=groupsFor(best,input,selection),machineTasks=Map.groupBy(best.tasks,task=>task.machine);
  const canRelease=release=>preservesCleaning(machineTasks,machineGroups,rules,release);
  const nextPolicy=policies[trace.length];
  const ordered=nextPolicy?[nextPolicy,...policies.filter(policy=>policy!==nextPolicy)]:policies.toSorted((a,b)=>b.weight-a.weight);
  let neighborhood,policy;
  for(const candidate of ordered){
   neighborhood=chooseNeighborhood(candidate,groups,tried,canRelease,deadline-9000);
   if(neighborhood){policy=candidate;break;}
  }
  if(!neighborhood)break;
  const releaseDemandIds=neighborhood.flatMap(group=>group.ids);
  const existing=new Map(best.demandResults.map(demand=>[demand.id,demand]));
  const limits=new Map(releaseDemandIds.map(id=>[id,existing.get(id).lateDays-(policy.size===1?1:0)]));
  const priorityDemandIds=neighborhood.toSorted((a,b)=>a.due-b.due||b.late-a.late).flatMap(group=>group.ids);
  const plan=calculateWorkbook(input,selection,'backfill',{basePlan:best,budgetMs:Math.min(7000,deadline-Date.now()-2000),
   retainedTrial:{releaseDemandIds,priorityDemandIds,delivery:{limits,offsets:policy.offsets}}});
  const metrics=deliveryOptimizationMetrics(plan,baseline);
  const accepted=plan.verification?.status==='pass'&&metrics.lateDays<after.lateDays&&preservesDeliveryCoverage(best,plan);
  trace.push({algorithm:policy.label,demands:releaseDemandIds.length,accepted,lateDays:accepted?metrics.lateDays:after.lateDays});
  if(accepted){
   policy.weight+=Math.max(1,(after.lateDays-metrics.lateDays)/2);
   best=plan;after=metrics;improvements.push(after.lateDays);
  }else policy.weight=Math.max(.5,policy.weight*.82);
  report({trace:[...trace],improvements:[...improvements]},accepted?best:undefined);
 }
 if(after.lateDays===0)stop='zero';
 else if(deadline-Date.now()<=9000)stop='budget';
 return {plan:best,trace,improvements,stop};
}
