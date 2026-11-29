import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { calculateWorkbook, verifyWorkbookPlan } from './workbook-plan.mjs';
import { knownMinuteStops, minuteShiftLookup, routeMinutes } from './workbook-minute.mjs';
import { optimizationCoverageIssues, optimizationMetrics, optimizationSignature, orderOptimizationDemands } from './workbook-optimization.mjs';
import { hash, rows } from './workbook-model.mjs';

const arrival = result => result.arrivalMinute ?? result.arrivalDay;
const demandIds = task => task.demandIds ?? [task.orderId];
const position = task => [task.productId, task.routeStepId, task.machine, task.start, task.end, task.quantity];
const groupBy = (records, key) => Map.groupBy(records, key);
const compare = (a, b) => b.scheduled - a.scheduled || b.onTime - a.onTime || b.kg - a.kg ||
 a.lateDays - b.lateDays || a.cleaningMinutes - b.cleaningMinutes || a.changedTasks - b.changedTasks;

function metrics(plan, baseline) {
 const result = optimizationMetrics(plan, baseline);
 return {...result,onTime:result.scheduled-result.late,kg:plan.demandSummary.totalKg-result.unplannedKg};
}

function protectedTasks(plan, selection) {
 const demandSet = new Set(plan.demandResults.map(r => r.id));
 const currentMinute = selection.currentMinute ?? selection.currentDay * 1440;
 return plan.tasks.filter(t => !demandSet.has(t.orderId) || t.start < currentMinute ||
  t.locked === true || ['locked','started','completed'].includes(t.executionStatus) ||
  ['已锁定','已开工','生产中','已完工'].includes(t.physicalStatus));
}

function candidateChecks(input, selection, baseline, plan, keepDeliveries, protectedAssignments, latestArrivalDays = {}) {
 if(hash(plan.conditions)!==hash(baseline.conditions)||hash(plan.source)!==hash(baseline.source)) return '冻结条件变化';
 if(optimizationCoverageIssues(input,selection,plan).length) return '冻结需求覆盖不一致';
 const verification=verifyWorkbookPlan(input,plan);
 if(verification.status!=='pass'||verification.notChecked?.length) return '独立校验未通过';
 const byId=new Map(plan.demandResults.map(r=>[r.id,r]));
 const delivered=new Map();
 for(const a of plan.allocations){
  if(a.need===a.consumer&&a.materialId===byId.get(a.need)?.productId)
   delivered.set(a.need,(delivered.get(a.need)??0)+a.quantity);
 }
 if(plan.demandResults.some(r=>Math.abs((delivered.get(r.id)??0)-(r.status==='scheduled'?r.quantity:0))>1e-6))
  return '逐笔产成品交付分配不守恒';
 if(keepDeliveries.some(before=>{
  const after=byId.get(before.id);
  const latestDay=latestArrivalDays[before.id];
  return after.status!=='scheduled'||before.quantity!==after.quantity||
   (latestDay===undefined?arrival(before)!==arrival(after):arrival(after)>arrival(before)||after.arrivalDay>latestDay);
 })) return '指定需求的全量或原到货日期变化';
 const afterTasks=new Map(plan.tasks.map(t=>[t.id,t]));
 if(protectedAssignments.some(t=>!afterTasks.has(t.id)||hash(t)!==hash(afterTasks.get(t.id)))) return '受保护工序变化';
 return null;
}

function capacityWindows(input, selection, baseline) {
 const shifts=minuteShiftLookup(input);
 const stops=groupBy(knownMinuteStops(input,selection.currentMinute??selection.currentDay*1440),s=>s.resource);
 const occupancies=groupBy(baseline.occupations??[],o=>o.resource);
 const equipment=groupBy(rows(input,'设备与工装').filter(r=>r['资源类别']==='设备'&&Number(r['可用数量'])>0),r=>r['资源组编号']);
 const crews=new Map(rows(input,'班组资源').map(r=>[r['班组编号'],r]));
 const routes=groupBy(rows(input,'工艺路线'),r=>r['成品编号']);
 const cache=new Map();
 function fittingWindows(route, lastDay) {
  const key=JSON.stringify([route['路线工序编号'],lastDay]);
  if(cache.has(key)) return cache.get(key);
  const crew=crews.get(route['班组编号']),duration=routeMinutes(route,1);
  let count=0;
  for(const resource of equipment.get(route['设备组编号'])??[]){
   const id=resource['资源编号'];
   const blocks=[...(occupancies.get(id)??[]),...(stops.get(id)??[])].toSorted((a,b)=>a.start-b.start);
   for(let day=selection.startDay;day<=lastDay;day++) for(const window of shifts(crew,day,id)){
    let start=window.start;
    for(const block of blocks){
     if(block.end<=start)continue;
     if(block.start>=window.end||block.start-start>=duration)break;
     start=Math.max(start,block.end);
    }
    if(window.end-start>=duration)count++;
   }
  }
  cache.set(key,count);
  return count;
 }
 return demand => {
  const lastDay=Math.min(selection.endDay-1,Number(demand['按要求日最晚发运日'])+selection.maxLateDays);
  return Math.min(Infinity,...(routes.get(demand['成品编号'])??[]).map(route=>fittingWindows(route,lastDay)));
 };
}

function localTrial(input, baseline, protectedIds, attempt) {
 const resources=new Map(rows(input,'设备与工装').map(r=>[r['资源编号'],r]));
 const occupied=groupBy(baseline.tasks,t=>t.machine);
 const groupMinutes=new Map();
 for(const task of baseline.tasks){
  const group=resources.get(task.machine)?.['资源组编号'];
  groupMinutes.set(group,(groupMinutes.get(group)??0)+task.duration);
 }
 const cooling=baseline.tasks.filter(t=>t.label?.includes('冷却'));
 const candidates=cooling.length?cooling:baseline.tasks;
 const merged=new Set((baseline.demandMerge?.batches??[]).flatMap(b=>b.demands.map(r=>r.id)));
 const selected=new Set(baseline.demandResults.filter(r=>r.status==='scheduled').map(r=>r.id));
 const byResource=candidates.filter(t=>selected.has(t.orderId)&&!merged.has(t.orderId)&&!protectedIds.has(t.orderId))
  .toSorted((a,b)=>(groupMinutes.get(resources.get(b.machine)?.['资源组编号'])??0)-
   (groupMinutes.get(resources.get(a.machine)?.['资源组编号'])??0)||b.duration-a.duration||a.start-b.start);
 const order=[...new Map(byResource.map(t=>[t.orderId,t])).keys()];
 const left=order[attempt], anchor=byResource.find(t=>t.orderId===left);
 if(!anchor)return null;
 const neighbor=(occupied.get(anchor.machine)??[]).filter(t=>order.includes(t.orderId)&&t.orderId!==left)
  .toSorted((a,b)=>Math.abs(a.start-anchor.start)-Math.abs(b.start-anchor.start))[0];
 const alternate=rows(input,'设备与工装').find(r=>r['资源类别']==='设备'&&
  r['资源组编号']===resources.get(anchor.machine)?.['资源组编号']&&r['资源编号']!==anchor.machine&&Number(r['可用数量'])>0);
 const priorityDemandIds=[neighbor?.orderId,left].filter(Boolean);
 return {releaseDemandIds:priorityDemandIds,priorityDemandIds,
  ...(alternate?{preferredMachines:{[left]:{[anchor.routeStepId]:alternate['资源编号']}}}:{})};
}

export function workbookRuleTrialImpact(before, after) {
 const tasksFor=plan=>{
  const grouped=new Map();
  for(const task of plan.tasks) for(const id of demandIds(task)){
   if(!grouped.has(id))grouped.set(id,[]);
   grouped.get(id).push(task);
  }
  return grouped;
 };
 const beforeTasks=tasksFor(before),afterTasks=tasksFor(after);
 const afterById=new Map(after.demandResults.map(r=>[r.id,r]));
 return before.demandResults.flatMap(a=>{
  const b=afterById.get(a.id),old=beforeTasks.get(a.id)??[],next=afterTasks.get(a.id)??[];
  const added=a.status==='unplanned'&&b.status==='scheduled',dropped=a.status==='scheduled'&&b.status==='unplanned';
  const postponed=a.status==='scheduled'&&b.status==='scheduled'&&arrival(b)>arrival(a);
  const moved=a.status==='scheduled'&&b.status==='scheduled'&&
   optimizationSignature({tasks:old,demandResults:[]})!==optimizationSignature({tasks:next,demandResults:[]});
  if(!added&&!dropped&&!postponed&&!moved&&arrival(a)===arrival(b))return [];
  return [{id:a.id,added,dropped,postponed,moved,beforeArrival:arrival(a),afterArrival:arrival(b),
   ...(added||dropped||moved?{beforeOperations:old.map(position),afterOperations:next.map(position)}:{})}];
 });
}

function trial({input,selection,source,retainedTrial,budgetMs}) {
 const remaining=budgetMs-(retainedTrial?.priorityDemandIds ? 4500 : 6000);
 if(remaining<=0)return {stop:'本轮预算不足',completed:false};
 const plan=calculateWorkbook(input,selection,'backfill',{basePlan:source,capacityRefinement:true,budgetMs:remaining,retainedTrial});
 return {plan,stop:plan.backfill?.stop??'finished',completed:true};
}

if(!isMainThread&&workerData?.workbookRuleTrial){
 try{ parentPort.postMessage(trial(workerData.workbookRuleTrial)); }
 catch(error){ parentPort.postMessage({stop:'试排计算失败',completed:false,detail:error.message}); }
}

async function runTrial(options) {
 const worker=new Worker(new URL(import.meta.url),{workerData:{workbookRuleTrial:options}});
 let timer;
 try{
  return await new Promise(resolve=>{
   const failed={stop:'试排进程中断',completed:false};
   timer=setTimeout(()=>resolve({stop:'本轮预算耗尽',completed:false}),options.budgetMs);
   worker.once('message',resolve);
   worker.once('error',()=>resolve(failed));
   worker.once('exit',()=>resolve(failed));
  });
 }finally{
  clearTimeout(timer);
  await worker.terminate();
 }
}

function ruleTrialSource({input,run,protectedDemandIds,budgetMs}) {
 const {selection,result:baseline}=run;
 if(!Number.isSafeInteger(budgetMs)||budgetMs<1||baseline.timeUnit!=='minute'||!input.scenarioConditions||
  input.urgentOrder||input.urgentWorkspace||run.planRevision||selection.maxLateDays!==5||
  selection.allowDemandMerge!==true||selection.allowShiftBackfill!==true) throw Error('试排授权与冻结条件不符');
 const baseById=new Map(baseline.demandResults.map(r=>[r.id,r]));
 const keepDeliveries=protectedDemandIds.map(id=>baseById.get(id));
 if(keepDeliveries.some(r=>r?.status!=='scheduled'||!Number.isFinite(arrival(r))))throw Error('指定需求缺少原全量交付记录');
 return {selection,baseline,baseById,keepDeliveries};
}

export async function runWorkbookGapFillRule({input,run,protectedDemandIds,budgetMs}) {
 const deadline=Date.now()+budgetMs;
 const {selection,baseline}=ruleTrialSource({input,run,protectedDemandIds,budgetMs});
 const keptDeliveries=baseline.demandResults.filter(r=>r.status==='scheduled');
 const verify=plan=>candidateChecks(input,selection,baseline,plan,keptDeliveries,baseline.tasks);
 const baseProblem=verify(baseline);
 if(baseProblem)throw Error(baseProblem);
 const baseMetrics=metrics(baseline,baseline);
 const remaining=deadline-Date.now();
 if(remaining<=0)return {baseMetrics,bestMetrics:baseMetrics,stop:'总计算时限'};
 const outcome=await runTrial({input,selection,source:baseline,retainedTrial:{},budgetMs:remaining});
 if(!outcome.plan)return {baseMetrics,bestMetrics:baseMetrics,stop:outcome.stop};
 const candidate=outcome.plan,problem=verify(candidate);
 if(problem)return {baseMetrics,bestMetrics:baseMetrics,stop:problem};
 const bestMetrics=metrics(candidate,baseline);
 if(bestMetrics.scheduled<=baseMetrics.scheduled||bestMetrics.onTime<baseMetrics.onTime||bestMetrics.kg<baseMetrics.kg)
  return {baseMetrics,bestMetrics:baseMetrics,stop:'补空档未改善基线'};
 return {baseMetrics,bestMetrics,stop:outcome.stop,candidate,impact:workbookRuleTrialImpact(baseline,candidate)};
}

export async function runWorkbookRuleTrial({input,run,protectedDemandIds,latestArrivalDays={},budgetMs}) {
 const started=Date.now(),deadline=started+budgetMs;
 const {selection,baseline,baseById,keepDeliveries}=ruleTrialSource({input,run,protectedDemandIds,budgetMs});
 const protectedAssignments=protectedTasks(baseline,selection);
 const protectedIds=new Set([...protectedDemandIds,...protectedAssignments.flatMap(demandIds)]);
 const verify=plan=>candidateChecks(input,selection,baseline,plan,keepDeliveries,protectedAssignments,latestArrivalDays);
 const baseProblem=verify(baseline);
 if(baseProblem)throw Error(baseProblem);
 const baseMetrics=metrics(baseline,baseline);
 let best=baseline,bestMetrics=baseMetrics,withoutImprovement=0;
 const demands=rows(input,'每日需求').filter(r=>baseById.has(r['需求编号']));
 const delivery=orderOptimizationDemands(demands,'delivery'),score=capacityWindows(input,selection,baseline);
 const windows=new Map(delivery.map(r=>[r,score(r)]));
 const bottleneck=delivery.toSorted((a,b)=>windows.get(a)-windows.get(b));
 const prioritize=order=>({priorityDemandIds:order.map(r=>r['需求编号'])});
 const orders=[
  {name:'最早交期优先补排',retainedTrial:prioritize(delivery)},
  {name:'同品优先补排',retainedTrial:prioritize(orderOptimizationDemands(demands,'cleaning'))},
  {name:'瓶颈可用时段最少优先补排',retainedTrial:prioritize(bottleneck)},
 ];
 const rounds=[];
 let stop='试排轮次用完';
 for(let index=0;index<orders.length+3;index++){
  const local=index>=orders.length;
  if(local&&withoutImprovement>=2){stop='局部连续两轮无改善';break;}
  const settings=orders[index]??{name:'瓶颈工序链局部重排',retainedTrial:localTrial(input,best,protectedIds,index-orders.length)};
  if(local&&!settings.retainedTrial){stop='无可调整的瓶颈工序链';break;}
  const remaining=deadline-Date.now()-2400;
  if(remaining<=1600){stop='总计算时限';break;}
  const slice=Math.floor(remaining/(index<orders.length?orders.length+2-index:index<orders.length+2?orders.length+2-index:1));
  const at=Date.now();
  const outcome=await runTrial({input,selection,source:local?best:baseline,retainedTrial:settings.retainedTrial,budgetMs:slice});
  const record={rule:settings.name,elapsedMs:Date.now()-at,stop:outcome.stop,completed:outcome.completed};
  if(settings.retainedTrial?.releaseDemandIds)record.retriedDemands=settings.retainedTrial.releaseDemandIds;
  if(outcome.detail)record.detail=outcome.detail;
  rounds.push(record);
  let improved=false;
  if(outcome.plan){
   const plan=outcome.plan,problem=verify(plan);
   record.rejection=problem;
   if(!problem){
    const candidate=metrics(plan,baseline);
    record.metrics=candidate;
    if(candidate.scheduled<baseMetrics.scheduled||candidate.onTime<baseMetrics.onTime||candidate.kg<baseMetrics.kg)
     record.rejection='已排笔数、准时笔数或排入重量低于基线';
    else if(compare(candidate,bestMetrics)<0){
     best=plan;
     bestMetrics=candidate;
     improved=true;
    }
   }
  }
  record.improved=improved;
  if(local)withoutImprovement=improved?0:withoutImprovement+1;
 }
 return {baseMetrics,bestMetrics,rounds,stop,elapsedMs:Date.now()-started,
  ...(best!==baseline?{candidate:best,impact:workbookRuleTrialImpact(baseline,best)}:{})};
}
