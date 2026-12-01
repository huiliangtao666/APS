import {calculateWorkbook} from './workbook-plan.mjs';
import { parentPort, workerData } from 'node:worker_threads';
import { calculate } from './planner.ts';
import {compareOptimization, isOptimizationSearch, optimizationMetrics, searchTimeoutMs} from './workbook-optimization.mjs';
import {optimizationSearchOrder, runOptimizationSearch} from './workbook-optimization-search.mjs';
import {shiftBackfillEnabled} from './workbook-scheduling-policy.mjs';
import {optimizeWorkbookTardiness} from './workbook-delivery-optimization.mjs';
try {
  const { executionData, revision, calculatedAt, conditions }=workerData;
  parentPort.postMessage({kind:'progress',phase:'计算中'});
  const {workbookData,selection,strategy,optimization,objective,refineCoverage,capacityRefinement}=workerData;
  const deadline=Date.now()+(workerData.coverageBudgetMs??searchTimeoutMs-12_000);
  function refine(plan){
    if(!refineCoverage||!plan||plan.verification.status!=='pass')return plan;
    if(!shiftBackfillEnabled(selection))return plan;
    parentPort.postMessage({kind:'checkpoint',plan});
    const candidate=calculateWorkbook(workbookData,selection,'backfill',{basePlan:plan,budgetMs:Math.max(0,deadline-Date.now()),capacityRefinement});
    if(objective&&(candidate.verification.status!=='pass'||
      compareOptimization(optimizationMetrics(candidate),optimizationMetrics(plan),undefined,objective)>0)){
      return {...plan,backfill:{seedScheduled:plan.demandSummary.scheduled,added:0,onTime:0,late:0,
        examined:candidate.backfill?.examined??0,stop:'base_preserved'}};
    }
    return candidate;
  }
  if(workerData.deliveryOptimization){
    const outcome=optimizeWorkbookTardiness({input:workbookData,selection,...workerData.deliveryOptimization,
      report:(progress,plan)=>parentPort.postMessage({kind:'delivery-trial-progress',...progress,plan})});
    parentPort.postMessage({kind:'delivery-trial-result',...outcome});
  }else if(workbookData&&optimization&&isOptimizationSearch(strategy)){
    const outcome=runOptimizationSearch({
      strategy,...optimization,objective,initialOrder:optimizationSearchOrder(workbookData,selection),
      ...(refineCoverage?{budgetMs:workerData.searchBudgetMs??22_000}:{}),
      calculate:order=>calculateWorkbook(workbookData,selection,order),
      report:(search,plan)=>parentPort.postMessage({kind:'checkpoint',search,plan})
    });
    parentPort.postMessage({kind:'result',...outcome,plan:refine(outcome.plan)});
  }else{
    if(workerData.gradePriorityBackfill){
      const seed=calculateWorkbook(workbookData,selection,strategy);
      parentPort.postMessage({kind:'checkpoint',plan:seed});
      const plan=calculateWorkbook(workbookData,selection,'backfill',{basePlan:seed,capacityRefinement,
        budgetMs:Math.max(0,deadline-Date.now()),priorityDemandIds:strategy});
      parentPort.postMessage({kind:'result',plan});
    }else{
    const rawStrategy=strategy==='mergeDelivery'?'delivery':refineCoverage&&strategy==='backfill'?'cleaning':strategy;
    const plan=workbookData?refine(calculateWorkbook(workbookData,selection,rawStrategy,{budgetMs:workerData.backfillBudgetMs})):calculate(executionData,revision,calculatedAt,conditions);
    parentPort.postMessage({kind:'result',plan});
    }
  }
} catch {
  // Never put raw stack/data or deployment credentials into persisted failures.
  parentPort.postMessage({kind:'failure',code:'calculation_error',message:'计算发生内部错误，未保存结果；请核对输入或联系维护人员。'});
}
