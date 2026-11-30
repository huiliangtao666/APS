import {metricNumber as n,metricUnit as unit} from './workbook-material-indicators.mjs';
const rows=(d,t)=>d.tables?.[t]||[],sum=xs=>xs.every(x=>x.quantity!==null)?xs.reduce((s,x)=>s+x.quantity,0):null;
const net=(r,left,total,done)=>{if(r[left]!==undefined&&r[left]!==null&&r[left]!=='')return n(r[left])>=0?n(r[left]):null;const q=n(r[total]),used=n(r[done]);return q===null||q<0?null:r[done]===undefined||r[done]===null||r[done]===''?q:used===null||used<0||used>q?null:q-used;};
export function materialDemandQuantity(v,c,id,u,requirements=[]){
 const d=v.input,p=v.run.result,facts=[],inside=day=>day===null||day>=c.from&&day<c.to;
 for(const r of rows(d,'每日需求').filter(r=>r['成品编号']===id)){
  const result=p.demandResults.find(x=>x.id===r['需求编号']);if(!result||!c.matches('orderId',r['需求编号'])||!c.matches('status',result.status))continue;
  const day=n(r['需求日'])??n(r['按要求日最晚发运日']);if(!inside(day))continue;
  let quantity=net(r,'净剩余需求千克','需求千克','已发运千克');if(n(r['需求千克'])===null&&r['净剩余需求千克']===undefined&&r['已发运千克']===undefined)quantity=unit(result.unit)===u?n(result.quantity):null;
  facts.push({id:r['需求编号'],kind:'直接需求',quantity:u==='千克'?quantity:null,day,source:'每日需求',basis:'优先净剩余，其次原量减已发运；无执行字段时取原需求量',parent:id});
 }
 if(Array.isArray(d.tables?.['物料需求来源'])){
  for(const r of rows(d,'物料需求来源').filter(r=>r['所需物料编号']===id)){const day=n(r['需料日']);if(!inside(day))continue;facts.push({id:r['物料需求编号'],kind:'关联需求',quantity:unit(r['数量单位'])===u?net(r,'净剩余需求数量','需求数量','已投料数量'):null,day,source:'物料需求来源',origin:r['来源生产建议编号'],parent:r['父项编号'],basis:'冻结来源净剩余需料；不叠加成功投料分配'});}
  for(const r of requirements.filter(r=>r.materialId===id&&r.calculations?.length&&inside(r.at===null?null:r.at/1440))){const same=facts.filter(f=>f.kind==='关联需求'&&(f.parent===r.consumer||f.origin===r.consumer)),covered=sum(same),quantity=r.unknown||covered===null?null:Math.max(0,r.quantity-covered);if(quantity===0)continue;facts.push({id:r.consumer,kind:'关联需求',quantity,day:r.at===null?null:r.at/1440,source:'显式在制剩余BOM',parent:r.need,basis:same.length?'同一在制对象与来源需料取较大值，仅补差额，不重复叠加':'期初在制明确尚待投入的BOM；不同于新生产建议来源，单独计量'});}
 }else for(const r of requirements.filter(r=>r.materialId===id&&(r.consumer!==r.need||r.calculations?.length)&&inside(r.at===null?null:r.at/1440)&&c.matches('orderId',r.need))){facts.push({id:r.consumer,kind:'关联需求',quantity:r.unknown?null:r.quantity,day:r.at===null?null:r.at/1440,source:'冻结投料分配/显式在制剩余BOM',parent:r.need,basis:'本运行未保存物料需求来源表，以已确认剩余需料补充，不推测未排BOM'});}
 const counts=new Map();for(const f of facts){const key=f.source+'|'+f.id;counts.set(key,(counts.get(key)||0)+1);}for(const f of facts)if(f.day===null||!f.id||counts.get(f.source+'|'+f.id)>1)f.quantity=null;
 const direct=facts.filter(f=>f.kind==='直接需求'),related=facts.filter(f=>f.kind==='关联需求');return {facts,direct:sum(direct),related:sum(related),quantity:sum(facts),note:'直接需求按需求日、关联需料按来源需料日筛选。未排客户需求仍计入；相关来源未保存客户需求身份时保持物料口径，不按同成品猜测归属。待补货另按已排计划/在制剩余待投料净算。'};
}
export function materialReplenishmentQuantity(v,{id,u,members,c}){
 const p=v.run.result,chosen=new Map(),suggestions=[];
 for(const m of members){const planId=m.values?.replenishmentPlanId||(m._kind==='replenishment'?m._raw?.id:null);if(planId){const r=(p.replenishmentPlans||[]).find(r=>r.id===planId);if(r)chosen.set(r.id,{id:r.id,quantity:unit(r.unit)===u?n(r.quantity):null,kind:'已提交补料计划',status:'运行时待确认',day:n(r.availableDay),need:r.need,basis:'冻结补料计划，可能含最小订货量及订货倍数'});}}
 const drafts=(v.input.drafts||[]).filter(r=>r.status==='adopted'&&r.materialId===id);
 for(const r of drafts){const day=n(r.needDay)??n(r.availableDay);if(day!==null&&(day<c.from||day>=c.to))continue;const key=r.replenishmentPlanId||r.id;if(chosen.has(key))continue;chosen.set(key,{id:r.id,quantity:unit(r.unit??u)===u?n(r.quantity):null,kind:'已确认模拟补单',status:'冻结输入已采用，尚非真实在途',day:n(r.availableDay),need:r.need||r.sourceRun,basis:'与同源补料计划去重，不重复计量'});}
 for(const [i,m]of members.entries())if(m.id.startsWith('suggestion:')){const r=(m.values.suggestionId?(p.suggestions||[]).find(r=>r.id===m.values.suggestionId):null)||(p.suggestions||[])[Number(m.id.split(':')[1])];if(!r||chosen.has(r.id)||drafts.some(d=>d.sourceRun===v.run.id&&d.suggestionId===r.id))continue;suggestions.push({id:r.id||'suggestion-'+i,quantity:unit(r.unit??u)===u?n(r.quantity):null,kind:'未采用采购建议',status:'建议，不是已下单',day:n(r.availableDay),need:r.need,basis:'只作采购参考，不抵扣待补货或增加在途'});}
 return {plans:[...chosen.values()],suggestions,quantity:sum([...chosen.values()]),suggested:sum(suggestions)};
}
