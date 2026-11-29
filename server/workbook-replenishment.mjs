import {rows,procurement,hash} from './workbook-model.mjs';
import {boundary,minuteMode} from './workbook-minute.mjs';

export const MATERIAL_POLICY='conditional-replenishment-fefo-v1';
export const MATERIAL_RECOVERY_POLICY='material-feed-recovery-v2';
const finite=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&Number.isFinite(Number(v));
export function makeReplenishment(d,{id,materialId,quantity,needDay,need,currentDay,currentMinute,startDay}){
 const material=rows(d,'物料主数据').find(m=>m['物料编号']===materialId);
 if(!material||material['物料来源']==='制造'||!(quantity>0))return null;
 const supplier=rows(d,'供应商与供货条件').filter(s=>s['物料编号']===materialId&&s['数量单位']===material['基础单位']&&['采购优先级','采购导期天数','检验天数','最小订货量','订货倍数'].every(f=>finite(s[f]))&&['采购导期天数','检验天数'].every(f=>Number.isInteger(Number(s[f]))&&Number(s[f])>=0)&&Number(s['最小订货量'])>=0&&Number(s['订货倍数'])>0).sort((a,b)=>Number(a['采购优先级'])-Number(b['采购优先级'])||String(a['供货关系编号']).localeCompare(String(b['供货关系编号'])))[0];
 if(!supplier||!finite(material['保质天数'])||!(Number(material['保质天数'])>0))return null;
 const minute=minuteMode(d),advice=procurement(quantity,supplier,Math.floor(needDay),currentDay),availableMinute=Math.max(advice.availableDay*1440+(minute?Math.max(boundary(d,'日粒度放行时点分钟',startDay,'CAL'),boundary(d,'日粒度到货时点分钟',startDay,'CAL')):0),minute?currentMinute:currentDay*1440),expiryDay=advice.availableDay+Number(material['保质天数']),expiryMinute=expiryDay*1440+(minute?boundary(d,'批次到期日内失效分钟',startDay):0);
 if(expiryMinute<=availableMinute||material['基础单位']==='个'&&!Number.isInteger(advice.quantity))return null;
 return {id,materialId,unit:material['基础单位'],quantity:advice.quantity,netGap:quantity,need,needDay,...advice,availableMinute,expiryDay,expiryMinute,relationId:supplier['供货关系编号'],supplierId:supplier['供应商编号'],status:'submitted_pending_confirmation',conditional:true,sourceVersion:d.version,supplierHash:hash(supplier),shelfDays:Number(material['保质天数']),source:{sheet:'供应商与供货条件',row:supplier._row,record:supplier['供货关系编号']}};
}

// Validate every conditional supply against the frozen supplier/material facts.
// Physical inventory, adopted drafts and past results retain their own checks.
export function verifyReplenishments(d,p){
 const issues=[],plans=p.replenishmentPlans||[],ids=new Set(),usage=new Map();
 if(!plans.length&&!(p.allocations||[]).some(a=>a.supplyId?.startsWith('replenishment:')))return issues;
 if(p.materialPolicy!==MATERIAL_POLICY)issues.push('补料计划缺少对应计算契约');
 for(const r of plans){
  if(ids.has(r.id))issues.push('补料计划编号重复 '+r.id);ids.add(r.id);
  const inherited=(d.urgentOrder?.seedReplenishmentPlans||[]).find(x=>x.id===r.id);
  if(inherited){if(hash(inherited)!==hash(r))issues.push('受保护补料计划被改写 '+r.id);continue;}
  const material=rows(d,'物料主数据').find(m=>m['物料编号']===r.materialId),supplier=rows(d,'供应商与供货条件').find(s=>s['供货关系编号']===r.relationId),minute=p.timeUnit==='minute',currentDay=d.urgentOrder?.observationDay??Math.max(p.conditions.currentDay,Math.floor((d.urgentOrder?.observationMinute??p.conditions.currentMinute??p.conditions.currentDay*1440)/1440)),currentMinute=Math.max(p.conditions.currentMinute??p.conditions.currentDay*1440,d.urgentOrder?.observationMinute??0);
  if(!supplier||!material||material['物料来源']==='制造'||supplier['物料编号']!==r.materialId||supplier['数量单位']!==r.unit||material['基础单位']!==r.unit||!(r.netGap>0)||!Number.isFinite(r.needDay)||r.needDay<p.conditions.startDay||!['采购导期天数','检验天数','最小订货量','订货倍数'].every(f=>finite(supplier[f]))){issues.push('补料计划来源/缺口不符 '+r.id);continue;}
  // Deliberately reconstruct arithmetic here instead of calling the planner's builder.
  const lead=Number(supplier['采购导期天数'])+Number(supplier['检验天数']),multiple=Number(supplier['订货倍数']),quantity=Math.ceil(Math.max(r.netGap,Number(supplier['最小订货量']))/multiple)*multiple,theoretical=Math.floor(r.needDay)-lead,order=Math.max(currentDay,theoretical),available=order+lead,shelf=Number(material['保质天数']),release=available*1440+(minute?Math.max(boundary(d,'日粒度放行时点分钟',p.conditions.startDay,'CAL'),boundary(d,'日粒度到货时点分钟',p.conditions.startDay,'CAL')):0),expiry=(available+shelf)*1440+(minute?boundary(d,'批次到期日内失效分钟',p.conditions.startDay):0);
  if(!Number.isInteger(lead)||lead<0||!(multiple>0)||!(shelf>0)||r.quantity!==quantity||r.orderDay!==order||r.theoreticalOrderDay!==theoretical||r.availableDay!==available||r.availableMinute!==Math.max(release,minute?currentMinute:currentDay*1440)||r.expiryDay!==available+shelf||r.expiryMinute!==expiry||r.expiryMinute<=r.availableMinute||r.supplierHash!==hash(supplier)||r.supplierId!==supplier['供应商编号']||r.sourceVersion!==d.version||r.shelfDays!==shelf||r.status!=='submitted_pending_confirmation'||r.conditional!==true||r.unit==='个'&&!Number.isInteger(r.quantity))issues.push('补料计划供货条件/数量/日期不符 '+r.id);
 }
 for(const a of p.allocations||[]){if(!a.supplyId?.startsWith('replenishment:'))continue;
  const r=plans.find(r=>r.id===a.supplyId.slice(14)),feed=p.timeUnit==='minute'?a.feedMinute:a.feedDay*1440,total=(usage.get(r?.id)||0)+a.quantity;usage.set(r?.id,total);
  if(!r||!a.conditional||a.materialId!==r.materialId||a.unit!==r.unit||!(a.quantity>0)||!Number.isFinite(feed)||feed<r.availableMinute-1e-6||feed>=r.expiryMinute||total>r.quantity+1e-6)issues.push('补料条件供给资格/余额不符 '+a.supplyId);
 }
 for(const r of plans)if(!usage.has(r.id)||!(d.urgentOrder?.seedReplenishmentPlans||[]).some(x=>x.id===r.id)&&usage.get(r.id)<r.netGap-1e-6)issues.push('补料计划没有足量有效投料分配 '+r.id);
 return issues;
}
