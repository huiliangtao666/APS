import {procurementProjection,productionProjection} from './workbook-material-provisional.mjs';
import {metricNumber as n,metricUnit as unit} from './workbook-material-indicators.mjs';
const rows=(d,t)=>d.tables?.[t]||[];
// Read-only milestones and explicitly uncertain cycle-based dates. Estimates
// never become confirmed supply or turn allocations into manufacturing output.
export function materialBusinessEvents(v,{id,u,material,stock,transit,draft,clock,production,productionStates,pendingRequirements,allRequirements=[],members,rawOf,kindOf,c}){
 const d=v.input,p=v.run.result,events=[],purchases=[],diagnostics=[],productionFacts=[],issues=[],factor=p.timeUnit==='minute'?1:1440;
 const manufactured=/制造|自制|生产/.test(String(material?.['补给方式']||'')+String(material?.['物料来源']||''))||[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].some(r=>r['成品编号']===id),procured=!!id&&!manufactured;
 const add=(key,label,at,quantity,tone,lane,metric,extra={})=>events.push({milestone:true,key,label,at:n(at)??clock.at,end:null,quantity,unit:u,tone,lane,precision:'day',metric,...(n(at)===null?{unknownAt:true}:{}),...extra});
 const valid=(q,rawUnit)=>unit(rawUnit??u)===u?n(q):null;
 const inScope=(need,day)=>c.matches('orderId',need)&&c.matches('status',p.demandResults.find(x=>x.id===need)?.status)&&(day===null||day>=c.from&&day<c.to);
 const adopted=new Map(draft.filter(x=>x.status==='adopted'&&x.sourceRun===v.run.id).map(x=>[x.replenishmentPlanId||x.suggestionId||x.id,x]));
 const arrivalOf=r=>{if(n(r.arrivalDay)!==null)return Number(r.arrivalDay)*1440;const relation=rows(d,'供应商与供货条件').find(x=>x['供货关系编号']===r.relationId),lead=n(relation?.['采购导期天数']);return n(r.orderDay)!==null&&lead!==null?(Number(r.orderDay)+lead)*1440:null;};
 function purchase(r,source,confirmed=false){
  const a=adopted.get(r.id),saved=a||r,quantity=valid(saved.quantity,saved.unit),order=n(saved.orderDay),arrival=confirmed||a?arrivalOf(saved):null;
  purchases.push({id:r.id,need:r.need||saved.need,quantity,order:order===null?null:order*1440,arrival,confirmed:!!(confirmed||a),source,arrivalBasis:n(saved.arrivalDay)!==null?'确认计划保存的到货日':'确认计划下单日 + 冻结供货关系采购导期（不含检验）'});
 }
 for(const r of members)if(kindOf(r)==='replenishment'){const x=rawOf(p,r);if(x&&!purchases.some(f=>f.id===x.id))purchase(x,'已提交补料计划',x.confirmed===true||['confirmed','已确认'].includes(x.status));}
 for(const r of members)if(kindOf(r)==='suggestion'){const x=rawOf(p,r);if(x&&!purchases.some(f=>f.id===x.id))purchase(x,'采购建议');}
 for(const x of draft)if(!(x.sourceRun===v.run.id&&purchases.some(f=>f.id===(x.replenishmentPlanId||x.suggestionId||x.id)))&&inScope(x.need,n(x.needDay)??n(x.orderDay)))purchase({...x,id:'draft:'+x.id},'已确认模拟采购计划',true);
 // A retained need is authoritative for the same object; rejected trials must
 // not overwrite a newly netted requirement or be added repeatedly.
 const authoritative=new Set(pendingRequirements.map(r=>r.need)),candidate=new Map();
 for(const r of members){
  const raw=rawOf(p,r),kind=kindOf(r);if(!raw||raw.classification==='search_unplanned'||authoritative.has(r.need))continue;
  const e=raw.evidence||{},explicit=kind==='shortage'||raw.code==='SUPPLY_SHORTAGE'||e.kind==='supply-shortage';if(!explicit||raw.materialId!==id)continue;
  const quantity=valid(raw.quantity??e.quantity,raw.unit??e.unit),at=n(raw.needDay)!==null?Number(raw.needDay)*1440:n(e.needTime)!==null?Number(e.needTime)*(e.timeUnit==='minute'?1:1440):null;
  const key=String(r.need||raw.id||r.id),old=candidate.get(key);
  if(!old||quantity!==null&&(old.quantity===null||quantity>old.quantity))candidate.set(key,{id:key,need:r.need,quantity,at,source:r._candidate?'未排候选明确缺料记录':'冻结缺料记录',basis:'同一需料对象的失败试排取最大明确缺口，不累加重复候选；不冒充已确认采购计划'});
 }
 diagnostics.push(...candidate.values());
 for(const r of pendingRequirements)if(r.pending>0&&!purchases.some(f=>f.need===r.need)){
  if(procured)purchases.push({id:'need:'+r.id,need:r.need,quantity:r.pending,order:null,arrival:null,confirmed:false,source:'已排/在制剩余需料净缺口'});
 }
 for(const f of diagnostics)if(f.quantity>0&&!purchases.some(r=>r.need===f.need)&&procured)purchases.push({id:'issue:'+f.id,need:f.need,quantity:f.quantity,order:null,arrival:null,confirmed:false,source:f.source});
 if(stock.available>0)add('opening','期初库存（期初可用数量）',clock.at,stock.available,'stock',0,'stockAvailable');
 for(const l of stock.lots){if(!(l.free>0)||!l.validUnit)continue;if(l.expiry!==null)add('expiry:'+l.raw['库存批次编号'],'质保到期（未扣计划耗用）',l.expiry,l.free,'expiry',3,'stockAvailable',{precision:clock.minute?'minute':'day'});if(l.qualified&&l.ready>clock.at)add('release:'+l.raw['库存批次编号'],'期初库存预计放行',l.ready,l.free,'stock',0,'stockAvailable',{precision:clock.minute?'minute':'day'});}
 for(const t of transit){if(!(t.quantity>0))continue;if(t.confirmed){add('transit:'+t.id,'预计到货（采购确认；非实际已到货）',t.arrival,t.quantity,'conditional',2,'transit');if(t.expiry!==null)add('transit-expiry:'+t.id,'质保到期（确认采购预计批次）',t.expiry,t.quantity,'expiry',3,'transit',{precision:clock.minute?'minute':'day'});}else if(t.proposed&&!t.invalid&&!purchases.some(f=>f.id===t.id))purchases.push({id:t.id,quantity:t.quantity,order:n(t.raw['下单日'])===null?null:Number(t.raw['下单日'])*1440,arrival:null,confirmed:false,source:'采购记录未确认'});}
 for(const f of purchases){
  const original=[...draft,...(p.replenishmentPlans||[]),...(p.suggestions||[])].find(r=>r.id===f.id||'draft:'+r.id===f.id),estimate=procurementProjection(v,{material,id,u,order:f.order,relationId:original?.relationId,clock});
  f.estimateBase=estimate.base;
  if(!f.confirmed){f.arrival=estimate.arrival;f.arrivalBasis=estimate.basis;f.cycleDays=estimate.cycleDays;}
  f.provisional=!f.confirmed||f.arrival===null;
  add('purchase-start:'+f.id,'待采购发起（'+f.source+'）'+(f.order===null?'；按最早可发起日展示':''),f.order??f.estimateBase,f.quantity,'gap',1,'replenishmentQty',{phase:'start',sourceId:f.id});
  add('purchase-arrival:'+f.id,f.provisional?'待采购到货（最短采购周期推算，未确认）':'待采购到货（已确认计划，非实物库存）',f.arrival,f.quantity,'reference',2,'replenishmentQty',{phase:'finish',provisional:f.provisional,sourceId:f.id,basis:f.arrivalBasis});
 }
 for(const f of production.facts){
  const jobs=(p.tasks||[]).filter(t=>f.tasks.includes(t.id)),w=rows(d,'期初在制').find(w=>w['在制批次编号']===f.id),starts=jobs.map(t=>n(t.start)===null?null:t.start*factor).filter(x=>x!==null);
  const start=w&&n(w['已开工日'])!==null?Number(w['已开工日'])*1440:starts.length?Math.min(...starts):null;
  const first=jobs.filter(t=>t.start*factor===Math.min(...starts)),startQuantity=first.length&&u==='千克'?first.every(t=>n(t.quantity)!==null)?first.reduce((s,t)=>s+Number(t.quantity),0):null:f.quantity;
  productionFacts.push({id:f.id,need:f.need,quantity:f.quantity,startQuantity,start,finish:f.scheduled&&!f.failed?f.finish:null,referenceFinish:f.finish,confirmed:f.scheduled&&!f.failed,source:f.kind,basis:f.finishSource});
 }
 if(manufactured)for(const f of diagnostics)if(!productionFacts.some(r=>r.need===f.need&&!r.confirmed))productionFacts.push({...f,start:null,startQuantity:f.quantity,finish:null,confirmed:false,basis:f.basis});
 if(manufactured)for(const r of p.demandResults||[]){
  if(r.productId!==id||!inScope(r.id,null))continue;
  const quantity=valid(r.unplannedQuantity,r.unit)??(n(r.quantity)!==null&&n(r.scheduledQuantity)!==null&&unit(r.unit)===u?Math.max(0,r.quantity-r.scheduledQuantity):null);
  if(!(quantity>0)||productionFacts.some(f=>f.need===r.id&&!f.confirmed))continue;
  productionFacts.push({id:'unplanned:'+r.id,need:r.id,quantity,startQuantity:quantity,start:null,finish:null,confirmed:false,source:'未排需求',basis:'冻结需求结果中尚未排入的数量，不把交货日当成开工日'});
 }
 for(const f of productionFacts){
  if(f.quantity===0)continue;
  const wip=rows(d,'期初在制').some(w=>w['在制批次编号']===f.id),estimate=productionProjection(v,{material,id,quantity:f.quantity,clock,wipId:wip?f.id:null,start:f.start});
  f.estimateBase=estimate.base;
  if(!f.confirmed){f.finish=estimate.finish;f.cycleDays=estimate.cycleDays;f.finishBasis=estimate.basis;}
  f.provisional=!f.confirmed||f.finish===null;
  const carry=f.start!==null&&f.start<clock.at&&!f.confirmed;
  const actual=productionStates?.facts.find(x=>x.id===f.id),ongoing=actual?.inProgress>0,metric=ongoing?'inProduction':'production';
  add('production-start:'+f.id,(ongoing?'生产中（已有开工依据；':'生产安排开始（')+f.source+'）'+(f.start===null?'；按最早可启动日展示':''),carry?clock.at:f.start??f.estimateBase,f.startQuantity,'production',1,metric,{phase:'start',actualStart:f.start,carry,sourceId:f.id});
  add('production-end:'+f.id,f.provisional?'预计完工（最小生产周期推算，未确认）':'预计完工 / 预计生产（已确认排程产出）',f.finish,f.quantity,'supply',2,metric,{phase:'finish',provisional:f.provisional,sourceId:f.id,basis:f.finishBasis,precision:p.timeUnit==='minute'?'minute':'day'});
 }
 // A runtime failure is diagnostic evidence, not a purchase order. Keep its
 // cause and explicit quantity, and state separately whether material is short.
 const pendingKnown=pendingRequirements.every(r=>r.pending!==null),pending=pendingKnown?pendingRequirements.reduce((s,r)=>s+r.pending,0):null,diagnosticKnown=diagnostics.every(r=>r.quantity!==null),diagnostic=diagnosticKnown?diagnostics.reduce((s,r)=>s+r.quantity,0):null;
 const amount=q=>q===null?'？':q.toLocaleString('zh-CN')+(u?' '+u:'');
 const replenishment=pending>0?(procured?'需要采购':'需要补充生产')+amount(pending):diagnostic>0?(procured?'未排需求有采购缺口':'未排需求有生产缺口')+amount(diagnostic):pending===null||diagnostic===null?'是否需补料：数量依据缺失':'本物料未发现明确补料缺口';
 const supplyMode=material=>{const m=rows(d,'物料主数据').find(x=>x['物料编号']===material);return /制造|自制|生产/.test(String(m?.['补给方式']||'')+String(m?.['物料来源']||''))||[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].some(r=>r['成品编号']===material)?'生产':'采购';};
 for(const r of members.filter(r=>kindOf(r)==='finding')){
  const f=rawOf(p,r);if(!f)continue;
  const e=f.evidence||{},quantity=f.materialId===id?valid(f.quantity??e.quantity,f.unit??e.unit):productionFacts.find(x=>x.id===f.need)?.quantity??null;
  const linked=allRequirements.filter(x=>x.need===f.need),gaps=linked.filter(x=>x.pending>0).map(x=>({materialId:x.materialId,quantity:x.pending,unit:rows(d,'物料主数据').find(m=>m['物料编号']===x.materialId)?.['基础单位'],source:'剩余需料净算',mode:supplyMode(x.materialId)}));
  const covered=new Set(linked.map(x=>x.materialId)),extra=new Map();
  for(const x of [...(p.shortages||[]),...(f.evidence?.rejectedCandidate?.shortages||[])])if(x.need===f.need&&x.classification!=='search_unplanned'&&!covered.has(x.materialId)&&n(x.quantity)>0){const prior=extra.get(x.materialId);if(!prior||prior.quantity<x.quantity)extra.set(x.materialId,{materialId:x.materialId,quantity:Number(x.quantity),unit:x.unit,source:'冻结缺料记录（未排需求，未转确认计划）',mode:supplyMode(x.materialId)});}
  gaps.push(...extra.values());
  const assessment=gaps.length?gaps.map(x=>'需'+x.mode+' '+x.materialId+' '+x.quantity.toLocaleString('zh-CN')+' '+(x.unit||'（单位未提供）')).join('；'):linked.some(x=>x.pending===null)?'是否需补料：需料或供给数量依据缺失':f.materialId===id?replenishment:'未记录明确物料缺口；需解决资源或工序约束';
  issues.push({id:r.id,need:f.need,code:f.code,quantity,unit:u,reason:f.message||f.code,assessment,gaps});
  add('issue:'+r.id,'运行问题：'+(f.message||f.code)+'；'+assessment,(r.timeline?.events||[])[0]?.at??null,quantity,'issue',3,'risk',{issue:true,sourceId:r.id});
 }
 const issueSummary=[...new Set(issues.map(x=>x.assessment))].join('；')||replenishment;
 // Preserve each purchase/production identity so its start and finish stay paired.
 // Coalesce equivalent unpaired milestones only.
 const grouped=new Map();for(const e of events){if(e.precision==='day')e.at=Math.floor(e.at/1440)*1440;const key=JSON.stringify([e.label,e.at,e.tone,e.lane,e.metric,e.phase,e.unknownAt,e.provisional,e.carry,e.phase?e.sourceId:null]);const prior=grouped.get(key);if(prior&&prior.quantity!==null&&e.quantity!==null)prior.quantity=e.issue?Math.max(prior.quantity,e.quantity):prior.quantity+e.quantity;else if(!prior)grouped.set(key,{...e});}
 return {events:[...grouped.values()].sort((a,b)=>a.lane-b.lane||a.at-b.at),purchases,production:productionFacts,diagnostics,procured,replenishment,issueSummary,issues,pending,diagnostic};
}
