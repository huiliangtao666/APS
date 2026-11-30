import {quantityMath as Q} from '../src/lib/material-allocation.mjs';
import {purchaseConfirmation} from '../src/lib/material-status.mjs';
const rows=(d,t)=>d.tables?.[t]||[];
export const metricNumber=v=>v===null||v===undefined||String(v).trim()===''||!Number.isFinite(Number(v))?null:Number(v);
export const metricUnit=u=>({kg:'千克',KG:'千克'}[u]||u||null);
const total=list=>list.every(x=>x.quantity!==null)?list.reduce((s,x)=>s+x.quantity,0):null;

export function transitConfirmation(status){
 return purchaseConfirmation(status);
}

// A final operation contributes once per production batch. Intermediate steps
// are not additional output. Physical WIP is kept visible even if continuation
// failed; such a WIP is never offered as feasible supply for netting.
export function materialProduction(v,id,u){
 const d=v.input,p=v.run.result,minute=p.timeUnit==='minute',factor=minute?1:1440,tasks=p.tasks||[],routes=[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])],wips=rows(d,'期初在制').filter(w=>w['成品编号']===id),groups=new Map(),facts=[];
 for(const t of tasks.filter(t=>t.productId===id)){if(!t.productionId)continue;if(!groups.has(t.productionId))groups.set(t.productionId,[]);groups.get(t.productionId).push(t);}
 function finalGroup(group,product){const rs=routes.filter(r=>r['成品编号']===product).sort((a,b)=>Number(a['工序顺序'])-Number(b['工序顺序'])),finalId=rs.at(-1)?.['路线工序编号'];return finalId?group.filter(t=>t.routeStepId===finalId):[];}
 const done=t=>t.executionStatus==='completed'||t.physicalStatus==='已完成';
 for(const w of wips){
  const group=groups.get(w['在制批次编号'])||[],finals=finalGroup(group,id),completed=finals.filter(done).reduce((s,t)=>s+Number(t.quantity),0),raw=metricNumber(w['预计合格产出']),validUnit=metricUnit(w['数量单位'])===u,quantity=raw===null||!validUnit?null:Math.max(0,raw-completed),failed=(p.findings||[]).some(f=>f.need===w['在制批次编号']&&f.code==='WIP_REMAINING'),finish=finals.length?Math.max(...finals.map(t=>t.end*factor)):metricNumber(w['预计完工日'])===null?null:Number(w['预计完工日'])*1440;
  if(quantity===0)continue;
  facts.push({id:w['在制批次编号'],materialId:id,kind:'已开工在制',quantity,unit:u,finish,finishSource:finals.length?'冻结排程最终工序':'期初在制原预计完工日',scheduled:finals.length>0&&!failed,failed,source:{sheet:'期初在制',row:w._row,record:w['在制批次编号']},tasks:group.map(t=>t.id),need:w['在制批次编号']});groups.delete(w['在制批次编号']);
 }
 for(const [key,group] of groups){const finals=finalGroup(group,id);if(!finals.length){if(group.some(t=>t.executionStatus==='started'||t.executionPrefix)){const original=(d.urgentOrder?.baseGroups||[]).find(g=>g.id===key),q=metricNumber(original?.quantity);facts.push({id:key,materialId:id,kind:'已开工待续作',quantity:u==='千克'?q:null,unit:u,finish:null,finishSource:'未保存最终工序计划',scheduled:false,failed:true,need:group[0].orderId,source:{sheet:'执行事实及原计划批次',record:key},tasks:group.map(t=>t.id)});}continue;}const pending=finals.filter(t=>!done(t));if(!pending.length)continue;
  facts.push({id:key,materialId:id,kind:'已排入生产计划',quantity:u==='千克'&&pending.every(t=>metricNumber(t.quantity)!==null)?pending.reduce((s,t)=>s+Number(t.quantity),0):null,unit:u,finish:Math.max(...pending.map(t=>t.end*factor)),finishSource:'冻结排程最终工序',scheduled:true,failed:false,need:group[0].orderId,source:{sheet:'工艺路线',row:finals[0].source?.row,record:finals[0].routeStepId},tasks:group.map(t=>t.id)});
 }
 return {facts,quantity:total(facts),from:facts.length&&facts.every(f=>f.finish!==null)?Math.min(...facts.map(f=>f.finish)):null,to:facts.length&&facts.every(f=>f.finish!==null)?Math.max(...facts.map(f=>f.finish)):null,unreliable:facts.some(f=>f.failed||!f.scheduled||f.finish===null),unknown:facts.some(f=>f.quantity===null)};
}

export function productionSupplies(v,id,u){
 const d=v.input,p=v.run.result,factor=p.timeUnit==='minute'?1:1440,routes=[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].filter(r=>r['成品编号']===id).sort((a,b)=>Number(a['工序顺序'])-Number(b['工序顺序'])),finalId=routes.at(-1)?.['路线工序编号'],shelf=metricNumber(rows(d,'物料主数据').find(m=>m['物料编号']===id)?.['保质天数']),result=[];
 const groups=new Map();for(const t of p.tasks||[])if(t.productId===id&&t.routeStepId===finalId){if(!groups.has(t.productionId))groups.set(t.productionId,[]);groups.get(t.productionId).push(t);}
 for(const [key,tasks]of groups){if(rows(d,'期初在制').some(w=>w['在制批次编号']===key))continue;const ready=Math.max(...tasks.map(t=>t.end*factor));result.push({id:'production:'+key,quantity:u==='千克'&&tasks.every(t=>metricNumber(t.quantity)!==null)?tasks.reduce((s,t)=>s+Number(t.quantity),0):null,ready,expiry:shelf===null?null:ready+shelf*1440,eligible:shelf>0,kind:'计划制造产出'});}
 for(const w of rows(d,'期初在制').filter(w=>w['成品编号']===id)){
  if((p.findings||[]).some(f=>f.need===w['在制批次编号']&&f.code==='WIP_REMAINING'))continue;
  if(!(p.allocations||[]).some(a=>a.supplyId==='wip:'+w['在制批次编号'])&&!(p.tasks||[]).some(t=>t.productionId===w['在制批次编号']&&t.routeStepId===finalId))continue;
  const tasks=(p.tasks||[]).filter(t=>t.productionId===w['在制批次编号']),mapping=(d.mapping?.wip_remaining||[]).find(x=>x.id===w['在制批次编号']),completion=tasks.length?Math.max(...tasks.map(t=>t.end*factor)):p.timeUnit==='minute'?metricNumber(mapping?.completeMinute):metricNumber(w['预计完工日'])===null?null:Number(w['预计完工日'])*1440,release=p.timeUnit==='minute'?metricNumber(mapping?.releaseMinute):metricNumber(w['预计放行日'])===null?null:Number(w['预计放行日'])*1440;
  result.push({id:'wip:'+w['在制批次编号'],quantity:metricUnit(w['数量单位'])===u?metricNumber(w['预计合格产出']):null,ready:completion===null||release===null?null:Math.max(completion,release),expiry:completion===null||shelf===null?null:completion+shelf*1440,eligible:shelf>0,kind:'已采用在制续作产出'});
 }
 return result;
}

// View-only reconstruction: retained production feed + explicit remaining WIP
// BOM. Rejected-trial shortages and unplanned customer quantities are not orders.
// Reserve all retained real/confirmed allocations before netting any leftovers.
export function committedMaterialNeeds(v,c,{inventory,transit}){
 const d=v.input,p=v.run.result,mats=new Map(rows(d,'物料主数据').map(m=>[m['物料编号'],m])),requirements=new Map(),factor=p.timeUnit==='minute'?1:1440;
 const atOf=a=>metricNumber(a.feedMinute)??(metricNumber(a.feedDay)===null?null:Number(a.feedDay)*1440);
 const key=(consumer,material)=>String(consumer)+'|'+material;
 function add(consumer,material,need){const id=key(consumer,material);if(!requirements.has(id))requirements.set(id,{id,consumer,materialId:material,need,quantity:0,at:null,dateSource:'冻结投料分配',allocations:[],sources:[],calculations:[],unknown:false});return requirements.get(id);}
 for(const a of p.allocations||[]){if(a.executionConsumed)continue;const r=add(a.consumer||a.need,a.materialId,a.need),quantity=metricNumber(a.quantity);if(quantity===null||metricUnit(a.unit)!==metricUnit(mats.get(a.materialId)?.['基础单位']))r.unknown=true;else r.quantity+=quantity;const at=atOf(a);if(at!==null)r.at=r.at===null?at:Math.min(r.at,at);r.allocations.push(a);}
 for(const w of rows(d,'期初在制')){
  const mapping=(d.mapping?.wip_remaining||[]).find(m=>m.id===w['在制批次编号']);if(!Array.isArray(mapping?.remaining_material_bom_ids))continue;
  const expected=new Map();for(const bid of mapping.remaining_material_bom_ids){const b=rows(d,'物料清单').find(b=>b['用量关系编号']===bid);if(!b)continue;const id=b['子项编号'];let quantity=null;
   if([b['父项基准产出千克'],b['子项基准用量'],w['预计合格产出']].every(x=>metricNumber(x)!==null)&&Number(b['父项基准产出千克'])>0){let exact=Q.div(Q.mul(Q.q(String(b['子项基准用量'])),Q.q(String(w['预计合格产出']))),Q.q(String(b['父项基准产出千克'])));if(b['数量单位']==='个')exact=Q.ceil(exact);quantity=Q.num(exact);}
   if(!expected.has(id))expected.set(id,{quantity:0,unknown:false,boms:[]});const e=expected.get(id);if(quantity===null)e.unknown=true;else e.quantity+=quantity;e.boms.push({bid,source:b,calculated:quantity,wipQuantity:metricNumber(w['预计合格产出'])});
  }
  for(const [id,e] of expected){const r=add(w['在制批次编号'],id,w['在制批次编号']),consumed=(p.allocations||[]).filter(a=>a.executionConsumed&&a.consumer===w['在制批次编号']&&a.materialId===id).reduce((s,a)=>s+a.quantity,0);r.quantity=Math.max(r.quantity,Math.max(0,e.quantity-consumed));r.unknown||=e.unknown;r.executedConsumed=consumed;r.calculations.push(...e.boms.map(b=>({id:b.bid,wipQuantity:b.wipQuantity,parentBase:metricNumber(b.source['父项基准产出千克']),childBase:metricNumber(b.source['子项基准用量']),unit:b.source['数量单位'],calculated:b.calculated})));r.sources.push(...e.boms.map(b=>({sheet:'物料清单',row:b.source._row,record:b.bid})));
   if(r.at===null){const stepIds=e.boms.map(b=>(d.mapping?.feed_mappings||[]).find(f=>f.bom_id===b.bid)?.route_step_id),jobs=(p.tasks||[]).filter(t=>t.productionId===w['在制批次编号']&&stepIds.includes(t.routeStepId)),saved=(p.shortages||[]).filter(s=>s.need===w['在制批次编号']&&s.materialId===id&&metricNumber(s.needDay)!==null),mapped=p.timeUnit==='minute'?metricNumber(mapping.current_occupancy_minute_interval?.[1]):metricNumber(mapping.current_occupancy_day_interval?.[1]);
    if(jobs.length){r.at=Math.min(...jobs.map(t=>t.start*factor));r.dateSource='冻结续作工序开始时点';}else if(saved.length){r.at=Math.min(...saved.map(s=>s.needDay*1440));r.dateSource='冻结在制需料记录时点（未保证续作可解）';}else if(mapped!==null){r.at=mapped*factor;r.dateSource='在制当前工序保留结束时点，作为最早待投料边界';}
   }
  }
 }
 const supplies=new Map();function lots(id){if(supplies.has(id))return supplies.get(id);const u=metricUnit(mats.get(id)?.['基础单位']),stock=inventory(id,u),incoming=transit(id,u),values=[...stock.lots.map(l=>({id:'inventory:'+l.raw['库存批次编号'],quantity:l.free,ready:l.ready,expiry:l.expiry,eligible:l.qualified&&l.validUnit,uncertain:!l.validUnit||l.free===null||l.qualified&&(l.ready===null||l.expiry===null),kind:'期初库存'})),...incoming.filter(t=>t.confirmed).map(t=>({id:'transit:'+t.id,quantity:t.quantity,ready:t.ready,expiry:t.expiry,eligible:t.eligible,kind:'采购确认'})),...productionSupplies(v,id,u)].map(l=>({...l,used:0}));supplies.set(id,values);return values;}
 const usable=(l,at)=>l.eligible&&l.quantity!==null&&l.ready!==null&&l.expiry!==null&&at!==null&&l.ready<=at&&at<l.expiry;
 // Historical executed usage reserves its source but is not requested again.
 for(const a of (p.allocations||[]).filter(a=>a.executionConsumed)){const l=lots(a.materialId).find(l=>l.id===a.supplyId);if(l&&metricNumber(a.quantity)!==null)l.used+=a.quantity;}
 for(const r of requirements.values()){r.covered=0;r.coverage=[];r.additionalCoverage=[];for(const a of r.allocations){const l=lots(r.materialId).find(l=>l.id===a.supplyId);if(!l||!usable(l,atOf(a)))continue;const take=Math.min(a.quantity,Math.max(0,l.quantity-l.used));if(take>0){l.used+=take;r.covered+=take;r.coverage.push({supplyId:l.id,quantity:take,kind:l.kind,at:atOf(a)});}}}
 for(const r of [...requirements.values()].sort((a,b)=>(a.at??Infinity)-(b.at??Infinity)||a.id.localeCompare(b.id))){let left=Math.max(0,r.quantity-r.covered);r.unavailable=lots(r.materialId).filter(l=>!usable(l,r.at)).map(l=>({id:l.id,reason:!l.eligible?'质量/确认条件不满足':l.ready===null||l.expiry===null?'可用或效期时点缺失':l.ready>r.at?'晚于需料时点可用':r.at>=l.expiry?'需料时已到期':'缺少需料时点'}));
  for(const l of lots(r.materialId).filter(l=>usable(l,r.at)).sort((a,b)=>a.expiry-b.expiry||a.id.localeCompare(b.id))){const take=Math.min(left,Math.max(0,l.quantity-l.used));if(take>0){l.used+=take;left-=take;r.additionalCoverage.push({supplyId:l.id,quantity:take,kind:l.kind,at:r.at});}}
  r.uncertainSupplies=lots(r.materialId).filter(l=>l.uncertain||l.eligible&&(l.quantity===null||l.ready===null||l.expiry===null));r.pending=r.unknown||r.at===null||left>1e-9&&r.uncertainSupplies.length?null:left;
 }
 return {requirements:[...requirements.values()],supplies};
}
