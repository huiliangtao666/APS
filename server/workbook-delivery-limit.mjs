export function validateMaxLateDays(value){
 if(value!==undefined&&(!Number.isSafeInteger(value)||value<0))throw Error('允许最大逾期天数须为非负整数，留空表示不限');
}

export function deliveryLimitIssues(input,plan){
 const limit=plan.conditions?.maxLateDays;
 if(limit===undefined)return [];
 try{validateMaxLateDays(limit);}catch(e){return [e.message];}
 const dueDates=new Map((input.tables?.['每日需求']||[]).map(r=>[r['需求编号'],Number(r['最晚到货日'])]));
 const issues=[];
 for(const row of plan.demandResults||[]){
  if(row.arrivalDay===null&&row.status!=='scheduled')continue;
  const due=dueDates.get(row.id),lateDays=Math.max(0,row.arrivalDay-due);
  if(!Number.isSafeInteger(row.arrivalDay)||!Number.isSafeInteger(due)||row.lateDays!==lateDays||lateDays>limit)
   issues.push('预计到货超过允许逾期上限或交期数据不符 '+row.id);
 }
 return issues;
}
