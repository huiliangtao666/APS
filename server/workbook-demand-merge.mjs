import {rows} from './workbook-model.mjs';
import {boundary,minuteMode} from './workbook-minute.mjs';

export function validateDemandMerge(input,selection){
 const enabled=selection.allowDemandMerge;
 if(enabled!==undefined&&typeof enabled!=='boolean')throw Error('合批生产选项须为布尔值');
 if(enabled&&(!minuteMode(input)||input.urgentOrder))throw Error('合批生产适用于分钟版业务工作簿的常规排程');
}

export const mergeKey=row=>JSON.stringify([row['成品编号'],Number(row['最晚到货日'])]);

export function mergedDelivery(input,row,customer,readyMinute,startDay){
 const transport=Number(customer['运输天数']);
 const earliest=(Number(row['最早到货日'])-transport)*1440;
 const shipMinute=Math.max(readyMinute,earliest+boundary(input,'最早交付日内时点分钟',startDay));
 const arrivalDay=Math.floor(shipMinute/1440)+transport,latest=Number(row['最晚到货日']);
 return {shipMinute,arrivalDay,readyDay:Math.max(earliest,readyMinute)/1440,lateDays:Math.max(0,arrivalDay-latest)};
}

export function demandMergeIssues(input,plan){
 const batches=plan.demandMerge?.batches||[],tasks=plan.tasks||[];
 if(!batches.length&&!tasks.some(t=>t.demandIds)&&!(plan.demandResults||[]).some(r=>r.productionBatchId))return [];
 if(plan.conditions?.allowDemandMerge!==true)return ['合批结果未绑定允许合批的冻结条件'];
 const demands=new Map(rows(input,'每日需求').map(r=>[r['需求编号'],r]));
 const customers=new Map(rows(input,'客户与交付').map(r=>[r['客户编号'],r]));
 const results=new Map((plan.demandResults||[]).map(r=>[r.id,r]));
 const materials=new Map(rows(input,'物料主数据').map(r=>[r['物料编号'],r]));
 const allocationGroups=new Map();
 for(const a of plan.allocations||[])if(a.supplyId.startsWith('production:')){
  const key=a.supplyId.slice('production:'.length);
  (allocationGroups.get(key)||allocationGroups.set(key,[]).get(key)).push(a);
 }
 const batchTasks=new Map();
 for(const t of tasks)if(t.demandIds)(batchTasks.get(t.productionId)||batchTasks.set(t.productionId,[]).get(t.productionId)).push(t);
 const issues=[],seen=new Set();
 for(const batch of batches){
  const own=batchTasks.get(batch.id)||[],members=batch.demands||[],quantity=members.reduce((sum,r)=>sum+r.quantity,0);
  const ids=members.map(r=>r.id),claims=allocationGroups.get(batch.id)||[];
  const routes=rows(input,'工艺路线').filter(r=>r['成品编号']===batch.productId).toSorted((a,b)=>Number(a['工序顺序'])-Number(b['工序顺序']));
  const finals=own.filter(t=>t.routeStepId===routes.at(-1)?.['路线工序编号']),final=finals[0];
  const differentDue=new Set(ids.map(id=>demands.get(id)).filter(Boolean).map(mergeKey)).size!==1;
  if(!batchTasks.delete(batch.id)||members.length<2||!routes.length||batch.quantity!==quantity||differentDue||
     own.length!==routes.length||routes.some(r=>own.filter(t=>t.routeStepId===r['路线工序编号']).length!==1)||
     own.some(t=>t.quantity!==quantity||t.productId!==batch.productId||t.orderId!==ids[0]||JSON.stringify(t.demandIds)!==JSON.stringify(ids))||
     tasks.filter(t=>t.productionId===batch.id).length!==own.length||claims.length!==members.length||!final){
   issues.push('合批任务或供给分配不守恒 '+batch.id);
   continue;
  }
  for(const member of members){
   const row=demands.get(member.id),result=results.get(member.id),customer=customers.get(row?.['客户编号']);
   if(seen.has(member.id)||!row||!customer||row['成品编号']!==batch.productId||member.quantity!==Number(row['需求千克'])||result?.status!=='scheduled'||result.productionBatchId!==batch.id){
    issues.push('合批需求来源或数量不符 '+member.id);
    continue;
   }
   seen.add(member.id);
   const ownClaims=claims.filter(a=>a.need===member.id&&a.consumer===member.id);
   const [claim]=ownClaims,delivery=mergedDelivery(input,row,customer,final.end,plan.conditions.startDay);
   const expiry=final.end+Number(materials.get(batch.productId)?.['保质天数'])*1440;
   const shelf=(Number(customer['运输天数'])+Number(row['到货剩余保质天数']))*1440;
   if(ownClaims.length!==1||claim?.quantity!==member.quantity||claim?.materialId!==batch.productId||claim?.source?.taskId!==final.id||claim?.source?.productionId!==batch.id||
      claim?.feedMinute!==delivery.shipMinute||result.readyDay!==delivery.readyDay||result.arrivalDay!==delivery.arrivalDay||result.lateDays!==delivery.lateDays||
      !(delivery.shipMinute<expiry&&delivery.shipMinute+shelf<=expiry))issues.push('合批交付、效期或批次追溯不符 '+member.id);
  }
 }
 if(batchTasks.size||(plan.demandResults||[]).some(r=>r.productionBatchId&&!seen.has(r.id)))issues.push('存在缺少合批记录的任务或需求');
 return issues;
}
