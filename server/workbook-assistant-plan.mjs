import {randomUUID} from 'node:crypto';
import {hash} from './workbook-model.mjs';
import {verifyWorkbookPlan} from './workbook-plan.mjs';
import {optimizationCoverageIssues,optimizationMetrics,optimizationSignature} from './workbook-optimization.mjs';
import {computationInput} from './workbook-workbench.mjs';
import {workbookQueryBoundContext} from './workbook-query-report-context.mjs';
import {workbookDateLabel} from './workbook-assistant-contract.mjs';
import {workbookDateTime} from '../src/lib/workbook-dates.ts';
import {currentWorkbookRuns,workbookPlanId} from './workbook-read-metadata.mjs';
import {gradePriority,gradeComparison} from './workbook-assistant-priority.mjs';
import {optimizationBottlenecks} from './workbook-optimization-bottlenecks.mjs';

const block=(summary,findings=[])=>({state:'blocked',summary,findings,recommendations:[]});
const overlapsTargets=(task,targets)=>(task.demandIds||[task.orderId]).some(id=>targets.has(id));
const executionLinked=(ctx,run)=>ctx.readUrgentPlans().some(item=>item.headRunId===run.id);
export function assistantPlanProtection(ctx,run,input){
 if(input.dailyContext)return '这份计划属于日排程工作台，请通过日排程流程调整。';
 if(run.planRevision||executionLinked(ctx,run)||input.urgentOrder||input.urgentWorkspace)return '这份计划关联执行事实，请通过插单流程调整。';
}

export function assistantExecutionPlan(targets,reply,run){
 const requested=reply.executionPlan;
 const targetSet=new Set(targets);
 const existing=new Set(run.result.demandResults.filter(d=>d.status==='scheduled'&&!targetSet.has(d.id)).map(d=>d.id));
 if(!requested){
  const tokens=text=>new Set(text.toUpperCase().match(/[A-Z0-9][A-Z0-9_-]*/g));
  const byId=new Map(targets.map(id=>[id.toUpperCase(),id]));
  const preserve=new Map([...existing].map(id=>[id.toUpperCase(),id])),keepDeliveryDemandIds=new Set();
  for(const sentence of [...reply.findings,...reply.recommendations].join('。').split(/[。！？；\n]/)){
   if(!/(?:保住|保留|保持)(?:其|该需求的)?(?:原)?(?:预计)?(?:到货|交付)(?:日期|时间)/.test(sentence))continue;
   const named=[...tokens(sentence)].filter(id=>preserve.has(id)||byId.has(id));
   if(named.length===1&&preserve.has(named[0]))keepDeliveryDemandIds.add(preserve.get(named[0]));
  }
  return {priorityDemandIds:[...new Set([...Array.from(tokens(reply.summary),word=>byId.get(word)).filter(Boolean),...targets])],
   keepDeliveryDemandIds:[...keepDeliveryDemandIds]};
 }
 const {priorityDemandIds,keepDeliveryDemandIds}=requested;
 if(!Array.isArray(priorityDemandIds)||priorityDemandIds.length!==targetSet.size||new Set(priorityDemandIds).size!==targetSet.size||
    !priorityDemandIds.every(id=>targetSet.has(id))||!Array.isArray(keepDeliveryDemandIds)||keepDeliveryDemandIds.length>existing.size||
    new Set(keepDeliveryDemandIds).size!==keepDeliveryDemandIds.length||!keepDeliveryDemandIds.every(id=>existing.has(id)))return null;
 return {priorityDemandIds,keepDeliveryDemandIds,...(requested.priorityPolicy?{priorityPolicy:requested.priorityPolicy}:{})};
}

function tasksByDemand(tasks){
 const byDemand=new Map();
 for(const task of tasks)for(const id of task.demandIds||[task.orderId]){
  if(!byDemand.has(id))byDemand.set(id,[]);
  byDemand.get(id).push(task);
 }
 return byDemand;
}

async function solve(ctx,data,base,order,priorityPolicy){
 if(ctx.workers.size>=2)return null;
 const capacityRefinement=Boolean(data.scenarioConditions)&&base.result.timeUnit==='minute';
 const frozenSeconds=base.provenance?.executionBudget?.runSeconds;
 const budgetMs=capacityRefinement&&Number.isSafeInteger(frozenSeconds)&&frozenSeconds>0?frozenSeconds*1000:60000;
 const id=randomUUID();
 const worker=ctx.workerFactory({workbookData:computationInput(data),selection:base.selection,strategy:order,refineCoverage:!priorityPolicy,
  ...(priorityPolicy&&base.result.timeUnit==='minute'?{gradePriorityBackfill:true}:{}),
  capacityRefinement,coverageBudgetMs:Math.max(0,budgetMs-18000)});
 ctx.workers.set(id,worker);
 let timer;
 try{
  return await new Promise(resolve=>{
   let verified;
   timer=setTimeout(()=>resolve(verified),budgetMs);
   worker.on('message',message=>{
    if(message.kind==='checkpoint'&&message.plan?.verification?.status==='pass')verified=message.plan;
    if(message.kind==='result')resolve(message.plan??verified);
    else if(message.kind==='failure')resolve(verified);
   });
   worker.once('exit',()=>resolve(verified));
   worker.once('error',()=>resolve(verified));
  });
 }finally{
  clearTimeout(timer);
  try{await worker.terminate();}finally{ctx.workers.delete(id);}
 }
}

export async function executeAssistantPlan(ctx,job,reply,{previewOnly=false}={}){
 const ref=job.identity,current=()=>workbookQueryBoundContext(ctx,ref,job.businessActor);
 const {run:base,input}=current(),plan=base.result;
 const protection=assistantPlanProtection(ctx,base,input);
 if(protection)return block(protection);
 const targets=new Set(job.targets),byId=new Map(plan.demandResults.map(r=>[r.id,r]));
 if(!targets.size||[...targets].some(id=>!byId.has(id)))return block('未找到指定的需求。');
 const policy=job.executionPlan?.priorityPolicy||reply.executionPlan?.priorityPolicy;
 if(!policy&&[...targets].every(id=>byId.get(id).status==='scheduled'))
  return block('指定需求已经全部排入。', [...targets].map(id=>id+'预计 '+(workbookDateLabel(byId.get(id).arrivalDay,ref.dayZero)||'日期未记录')+' 到货'));
 const instructions=assistantExecutionPlan(job.targets,job.executionPlan?{...reply,executionPlan:job.executionPlan}:reply,base);
 if(!instructions)return block('确认方案的试排范围与冻结排程不一致，请重新分析。');
 let order=[...new Set([...instructions.priorityDemandIds,...instructions.keepDeliveryDemandIds,...byId.keys()])],gradeById;
 if(policy){
  try{({order,gradeById}=gradePriority(input,plan,policy));}catch(error){return block(error.message);}
  if(order.length!==targets.size||order.some(id=>!targets.has(id)))return block('等级优先试排必须覆盖当前冻结计划的完整需求范围。');
 }
 const candidate=job.approvedCandidate||await solve(ctx,input,base,order,policy);
 if(!candidate)return block('本次未取得可用候选方案，可稍后重试。',reply.findings);
 const lateLimit=base.selection.maxLateDays;
 if(Number.isInteger(lateLimit)&&candidate.demandResults.some(demand=>demand.status==='scheduled'&&demand.lateDays>lateLimit))
  return block('候选方案超过所选排程允许的逾期上限，已保留原结果。');
 const coverage=optimizationCoverageIssues(input,base.selection,candidate),checked=verifyWorkbookPlan(input,candidate);
 if(coverage.length||checked.status!=='pass'||checked.notChecked?.length)return block('候选方案未通过独立校验，原计划仍可使用。');
 const results=new Map(candidate.demandResults.map(r=>[r.id,r]));
 const missing=[...targets].filter(id=>results.get(id)?.status!=='scheduled');
 if(!policy&&missing.length)return block('优先重排后仍有指定需求未能完整安排。',[
  ...missing.map(id=>id+' 仍未排齐'),...reply.findings,
 ]);
 const changedDeliveries=instructions.keepDeliveryDemandIds.filter(id=>{
  const before=byId.get(id),after=results.get(id);
  return after?.status!=='scheduled'||(after.arrivalMinute??after.arrivalDay)>(before.arrivalMinute??before.arrivalDay);
 });
 if(changedDeliveries.length)return block('本次试排未能满足确认方案的交期保护。',changedDeliveries.map(id=>id+' 的原预计到货无法保留'));
 const protectedDemands=new Set(plan.demandResults.filter(r=>(policy||!targets.has(r.id))&&r.status==='scheduled').map(r=>r.id));
 const retained=p=>optimizationSignature({
  tasks:p.tasks.filter(t=>overlapsTargets(t,protectedDemands)||!(t.demandIds||[t.orderId]).some(id=>byId.has(id))),
  demandResults:p.demandResults.filter(d=>protectedDemands.has(d.id)),
 });
 if(!job.allowMove&&retained(plan)!==retained(candidate))
  return block('排入指定需求需要调整其他计划。本次保留原计划。',['可勾选“允许调整其他已排任务”后重新提交。']);
 current();
 if(executionLinked(ctx,base))return block('原计划在试排期间已纳入执行管理，请在插单流程继续处理。');
 const currentRuns=ctx.readMetadata().runs,baseInStore=currentRuns.find(r=>r.id===base.id&&!r.deletedAt);
 if(baseInStore?.resultHash!==base.resultHash)return block('原计划已变化，请重新打开最新结果后提问。');
 const sourceRunId=workbookPlanId(base);
 const activeRun=currentWorkbookRuns(currentRuns.filter(r=>r.datasetId===base.datasetId&&r.version===base.version&&workbookPlanId(r)===sourceRunId))[0];
 if(activeRun?.id!==base.id)return block('此排程已更新，请打开当前结果后继续调整。');
 const comparison=policy&&gradeComparison(input,plan,candidate,policy);
 const bottlenecks=optimizationBottlenecks(input,candidate);
 const focus=policy&&optimizationBottlenecks(input,{...candidate,demandResults:candidate.demandResults.filter(r=>gradeById.get(r.id)===policy.gradeOrder[0])});
 const trialFindings=['本次按等级和同等级交期顺序尝试，不代表已经证明全局最优。'];
 if(candidate.backfill?.stop==='base_preserved'){
  const rejected=candidate.backfill.rejectedCheck;
  trialFindings.push('保留式补排未产生可采用的新候选，已回退到原计划。'+(rejected?.status!=='pass'?'候选未通过独立校验。':'')+
   (rejected?.protectedAssignmentsChanged?'候选改变了应保留的已排任务。':''));
 }
 if(candidate.backfill?.stop==='budget')trialFindings.push('本轮补排已达到计算预算，未完成的尝试不能视为已证明不可排。');
 if(previewOnly)return {state:'preview',summary:comparison?.improvement<0?'试排降低了较高等级的覆盖，不建议采用。':'已按客户等级完成实际试排和独立校验。',
  findings:trialFindings,recommendations:[],candidate,
  planTrial:{status:comparison?.improvement>0?'passed':'not-improved',summary:comparison?.improvement<0?
   '已实际试排，但较高等级需求的覆盖下降，因此保留原计划，不提供采用操作。':comparison?.improvement===0?
   '本轮实际试排未找到等级覆盖更好的可采用候选，已保留原计划。':'已试排并独立校验；原计划尚未更新。',comparison,findings:trialFindings,
   changedTasks:optimizationMetrics(candidate,plan).changedTasks,
   bottlenecks:[...(focus?focus.stages.map(s=>({reason:policy.gradeOrder[0]+'：'+s.operation+(s.group?' / '+s.group:''),count:s.count})):[]),
    ...bottlenecks.stages.map(s=>({reason:s.operation+(s.group?' / '+s.group:''),count:s.count})),
    ...bottlenecks.constraints.map(s=>({reason:s.label,count:s.count})),
    ...(bottlenecks.deferred?[{reason:'计算预算内尚未完成补排检查，不能据此判定不可排',count:bottlenecks.deferred}]:[])].slice(0,5)}};
 if(comparison?.improvement<0)return block('候选降低了较高等级的需求覆盖，已保留原计划。');
 const id=randomUUID(),now=new Date().toISOString();
 const metrics=optimizationMetrics(candidate,plan),previous=optimizationMetrics(plan);
 candidate.verification=checked;
 candidate.solver={requested:'basic',actual:'basic',version:base.result.timeUnit==='minute'?'workbook-minute-v2':'workbook-day-v1',
  optimizationAlgorithm:{id:'assistant-priority',name:policy?'客户等级优先':'指定需求优先'},independentCheck:checked,finishedAt:now};
 const saved={id,status:candidate.status,datasetId:base.datasetId,version:base.version,inputHash:base.inputHash,inputRef:base.inputRef,
  selection:base.selection,provenance:base.provenance,solver:candidate.solver,result:candidate,resultHash:hash(candidate),createdAt:now,finishedAt:now,
  assistantJobId:job.id,assistantParentRunId:base.id,
  assistantAppliedAt:now,assistantSourceRunId:sourceRunId,
  assistantPlanCreatedAt:base.assistantPlanCreatedAt??currentRuns.find(r=>r.id===sourceRunId)?.createdAt??base.createdAt};
 const displaced=[],deliveryChanged=[],affectedDemands=[];
 const oldTasks=tasksByDemand(plan.tasks),newTasks=tasksByDemand(candidate.tasks);
 const signature=tasks=>optimizationSignature({tasks:tasks||[],demandResults:[]});
 for(const id of protectedDemands){
  const before=byId.get(id),after=results.get(id);
  const beforeArrival=workbookDateTime(before.arrivalDay,ref.dayZero)||null;
  const afterArrival=workbookDateTime(after.arrivalDay,ref.dayZero)||null;
  const arrivalChanged=(before.arrivalMinute??before.arrivalDay)!==(after.arrivalMinute??after.arrivalDay);
  const assignmentsChanged=signature(oldTasks.get(id))!==signature(newTasks.get(id));
  if(after.status==='unplanned')displaced.push(id);
  else if(arrivalChanged)deliveryChanged.push(id);
  if(before.status!==after.status||arrivalChanged||assignmentsChanged)
   affectedDemands.push({id,beforeArrival,afterArrival,status:after.status,arrivalChanged,assignmentsChanged});
 }
 const impact=(label,ids)=>label+' '+ids.length+' 笔'+(ids.length?'（'+ids.slice(0,6).join('、')+(ids.length>6?' 等':'')+'）':'');
 const outcome={state:'updated',summary:policy?'已采用客户等级优先的试排结果，未排需求及原因保留。':'指定需求已排入，当前版本的排程结果已更新。',
  findings:[...(input.scenarioConditions?['试排沿用了原方案冻结的产能模拟条件。']:[]),...(policy?comparison.after.map((r,i)=>r.grade+'已排 '+comparison.before[i].scheduled+' → '+r.scheduled+' 笔，准时 '+comparison.before[i].onTime+' → '+r.onTime+' 笔'):[...targets].map(id=>{
   const r=results.get(id),arrival=workbookDateLabel(r.arrivalDay,ref.dayZero);
   return id+(arrival?' 预计 '+arrival+' 到货':' 的到货日期未记录')+(r.lateDays>0?'，预计迟交 '+r.lateDays+' 天':'');
  })), '已排 '+previous.scheduled+' → '+metrics.scheduled+' 笔，预计迟交 '+previous.late+' → '+metrics.late+' 笔',
   '工序变动 '+metrics.changedTasks+' 项',impact('原已排需求改为未排',displaced),impact('原已排需求预计到货变更',deliveryChanged)],
  recommendations:[],runId:id,...(saved.assistantAppliedAt?{applied:true}:{}),changedTasks:metrics.changedTasks,affectedDemands};
 const counts=({scheduled,late})=>({scheduled,late});
 const assistantChange={targets:[...targets],before:counts(previous),after:counts(metrics)};
 ctx.persistAssistantRun({...saved,assistantOutcome:outcome,assistantChange},{id:randomUUID(),at:now,actor:job.actor,action:'workbook_assistant_plan_saved',runId:id,sourceRunId:base.id,requestId:job.id,reason:job.text});
 return outcome;
}
