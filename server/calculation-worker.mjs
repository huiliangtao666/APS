import {calculateWorkbook} from './workbook-plan.mjs';
import { parentPort, workerData } from 'node:worker_threads';
import { calculate } from './planner.ts';
import {isOptimizationSearch, searchTimeoutMs} from './workbook-optimization.mjs';
import {optimizationSearchOrder, runOptimizationSearch} from './workbook-optimization-search.mjs';
import {shiftBackfillEnabled} from './workbook-scheduling-policy.mjs';
try {
  const { executionData, revision, calculatedAt, conditions }=workerData;
  parentPort.postMessage({kind:'progress',phase:'计算中'});
  const {workbookData,selection,strategy,optimization,refineCoverage,capacityRefinement}=workerData;
  const deadline=Date.now()+(workerData.coverageBudgetMs??searchTimeoutMs-12_000);
  function refine(plan){
    if(!refineCoverage||!plan||plan.verification.status!=='pass')return plan;
    if(!shiftBackfillEnabled(selection))return plan;
    parentPort.postMessage({kind:'checkpoint',plan});
    return calculateWorkbook(workbookData,selection,'backfill',{basePlan:plan,budgetMs:Math.max(0,deadline-Date.now()),capacityRefinement});
  }
  if(workbookData&&optimization&&isOptimizationSearch(strategy)){
    const outcome=runOptimizationSearch({
      strategy,...optimization,initialOrder:optimizationSearchOrder(workbookData,selection),
      ...(refineCoverage?{budgetMs:workerData.searchBudgetMs??22_000}:{}),
      calculate:order=>calculateWorkbook(workbookData,selection,order),
      report:(search,plan)=>parentPort.postMessage({kind:'checkpoint',search,plan})
    });
    parentPort.postMessage({kind:'result',...outcome,plan:refine(outcome.plan)});
  }else{
    const rawStrategy=strategy==='mergeDelivery'?'delivery':refineCoverage&&strategy==='backfill'?'cleaning':strategy;
    const plan=workbookData?refine(calculateWorkbook(workbookData,selection,rawStrategy,{budgetMs:workerData.backfillBudgetMs})):calculate(executionData,revision,calculatedAt,conditions);
    parentPort.postMessage({kind:'result',plan});
  }
} catch {
  // Never put raw stack/data or deployment credentials into persisted failures.
  parentPort.postMessage({kind:'failure',code:'calculation_error',message:'计算发生内部错误，未保存结果；请核对输入或联系维护人员。'});
}
