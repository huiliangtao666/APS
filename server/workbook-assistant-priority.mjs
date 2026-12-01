// An executable capability with a bounded schema, not arbitrary generated code.
export function requestedGradePolicy(text=''){
 if(/(?:不要|不必|暂不|先不|仅讨论|只分析|只讨论|不执行|不重排)/.test(text))return null;
 if(!/(?:请|要求|帮我|根据|按照)[^。！？\n]*(?:重排|重新排|调整当前计划)/.test(text))return null;
 const grades=[...new Set(text.match(/[甲乙丙]级/g)||[])];
 if(grades.length!==3||!/(?:优先于|优先级|排序优先|等级优先)/.test(text))return null;
 return {kind:'customer-grade',gradeOrder:grades};
}

export function gradePriority(input,plan,policy){
 if(policy?.kind!=='customer-grade'||!Array.isArray(policy.gradeOrder)||policy.gradeOrder.length!==3||
    new Set(policy.gradeOrder).size!==3||policy.gradeOrder.some(g=>!['甲级','乙级','丙级'].includes(g)))
  throw Error('客户等级排序条件无效，未进行试排。');
 const customers=new Map((input.tables['客户与交付']||[]).map(r=>[r['客户编号'],r]));
 const rows=new Map((input.tables['每日需求']||[]).map(r=>[r['需求编号'],r]));
 const rank=new Map(policy.gradeOrder.map((g,i)=>[g,i])),gradeById=new Map();
 const demands=plan.demandResults.map(result=>{
  const row=rows.get(result.id),customer=customers.get(row?.['客户编号']);
  const grade=row?.['客户等级']||customer?.['客户等级'];
  if(!rank.has(grade)||customer?.['客户等级']&&customer['客户等级']!==grade)
   throw Error('需求 '+result.id+' 的客户等级缺失或与客户资料不一致，未猜测其优先级。');
  gradeById.set(result.id,grade);
  return {id:result.id,rank:rank.get(grade),due:Number(row['最晚到货日']),ship:Number(row['按要求日最晚发运日'])};
 });
 const finite=v=>Number.isFinite(v)?v:Infinity;
 demands.sort((a,b)=>a.rank-b.rank||finite(a.due)-finite(b.due)||finite(a.ship)-finite(b.ship)||a.id.localeCompare(b.id));
 return {order:demands.map(r=>r.id),gradeById};
}

export function gradeComparison(input,before,after,policy){
 const {gradeById}=gradePriority(input,before,policy);
 const metrics=plan=>policy.gradeOrder.map(grade=>{
  const rows=plan.demandResults.filter(r=>gradeById.get(r.id)===grade);
  const scheduled=rows.filter(r=>r.status==='scheduled');
  return {grade,total:rows.length,scheduled:scheduled.length,onTime:scheduled.filter(r=>!(r.lateDays>0)).length,
   unplanned:rows.length-scheduled.length,late:scheduled.filter(r=>r.lateDays>0).length};
 });
 const previous=metrics(before),candidate=metrics(after);
 // A lower-grade gain cannot compensate for losing higher-grade coverage.
 let improvement=0;
 for(let i=0;i<previous.length&&!improvement;i++)improvement=candidate[i].scheduled-previous[i].scheduled;
 return {before:previous,after:candidate,improvement};
}
