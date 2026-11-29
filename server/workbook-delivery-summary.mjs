import {deliveryQuantities} from '../src/lib/workbook-delivery.mjs';
const rows=(d,t)=>d.tables?.[t]||[],finite=v=>typeof v==='number'&&Number.isFinite(v),num=v=>Number(v.toFixed(3)).toLocaleString('zh-CN',{maximumFractionDigits:3});
const text=v=>typeof v==='string'&&v.trim()?v.trim():null;
const unique=items=>[...new Set(items.filter(Boolean))];
export function demandDeliveryEvidence(d,p){
 const byNeed=records=>{
  const index=new Map();
  for(const record of records||[]){
   const group=index.get(record.need);
   if(group)group.push(record);
   else index.set(record.need,[record]);
  }
  return index;
 };
 return {
  allocations:byNeed(p.allocations),recovery:byNeed(p.materialRecovery),findings:byNeed(p.findings),shortages:byNeed(p.shortages),
  routes:new Map([...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].reverse().map(r=>[r['路线工序编号'],r])),
  materials:new Map(rows(d,'物料主数据').slice().reverse().map(r=>[r['物料编号'],r])),
 };
}

// Explain only frozen evidence for this demand. A rejected whole-quantity
// candidate is a recorded search factor, not proof about every remaining batch.
export function demandDeliveryExplanation(d,p,r,evidence=demandDeliveryEvidence(d,p)){
 const get=table=>evidence[table].get(r.id)||[];
 const quantities=deliveryQuantities(r),unit=r.unit||'单位未记录';
 const quantity=v=>num(v)+unit;
 if(r.status==='scheduled'){
  const timing=finite(r.lateDays)&&r.lateDays>0?`预计迟到${num(r.lateDays)}天，计划到货晚于最晚交货日期`:finite(r.lateDays)&&finite(r.arrivalDay)?'按本运行计划交货':'本运行未保存完整交付时点';
  const conditional=get('allocations').some(a=>a.conditional);
  const replenishment=get('allocations').some(a=>a.supplyId?.startsWith('replenishment:'));
  const recovered=get('recovery').some(x=>x.status==='candidate_feasible');
  return '需求数量已完整安排；'+timing+(r.productionBatchId?'；使用合批生产 '+r.productionBatchId:'')+(replenishment?'；缺料已生成补料计划，已提交待确认，按预计可用时点条件排入':'')+(recovered?'；已调整物料供给与制造衔接，满足预计投料效期':'')+(conditional?'；含预计供给，须满足放行及有效期条件':'')+'。';
 }
 const prefix=quantities.remaining!==null&&quantities.completed+(quantities.scheduled??0)>0
  ?[quantities.completed>0?'已完成'+quantity(quantities.completed):'',quantities.scheduled>0?'已安排'+quantity(quantities.scheduled):'','剩余'+quantity(quantities.remaining)+'未排'].filter(Boolean).join('，')+'。'
  :'尚未完整排入。';
 const own=get('findings');
 const material=id=>[id,evidence.materials.get(id)?.['物料名称']].filter(Boolean).join(' ');
 const describe=f=>{
  const e=f.evidence||{},route=evidence.routes.get(f.routeStepId),step=[route?.['成品编号'],route?.['工序名称']].filter(Boolean).join(' ');
  if(f.code==='MAX_WAIT'){
   const legacyDates=/整数日期差/.test(e.comparison||''),scale=e.timeUnit==='day'&&!legacyDates?1440:1,unit=e.timeUnit==='day'&&legacyDates?'天':'分钟';
   const knownUnit=['day','minute'].includes(e.timeUnit),wait=knownUnit&&finite(e.comparedWait)?num(e.comparedWait*scale)+unit:null;
   const limit=finite(e.effectiveMaxWaitMinutes)?num(e.effectiveMaxWaitMinutes)+'分钟':knownUnit&&finite(e.maxWait)?num(e.maxWait*scale)+unit:null;
   return '工序衔接受限'+(step?'（'+step+'）':'')+(wait&&limit?'：候选等待'+wait+'，超过本运行上限'+limit:'：候选等待超过本运行上限');
  }
  if(f.code==='MATERIAL_AT_ACTUAL_FEED'){
   const what=material(f.materialId)||'供给物料',when=finite(e.actualFeed)&&finite(e.expiry)&&e.actualFeed>=e.expiry?'预计投料时已失效':finite(e.actualFeed)&&finite(e.ready)&&e.actualFeed<e.ready?'预计投料时尚未可用':'在候选投料时不满足可用时点或有效期要求';
   return what+'，'+when;
  }
  if(f.code==='DELIVERY_SHELF'){
   const tooEarly=[e.ready,e.earliestShip,e.shelfDays,e.transportDays,e.remainingShelfDays].every(finite)&&e.ready<e.earliestShip&&e.shelfDays>=e.transportDays+e.remainingShelfDays;
   return tooEarly?'生产时点过早，到要求交货时剩余保质期不足':'交付效期受限：到货剩余保质期不足';
  }
  if(f.code==='DELIVERY_LATE_LIMIT')return finite(e.lateDays)&&finite(e.maxLateDays)?'候选预计逾期'+num(e.lateDays)+'天，超过本次上限'+num(e.maxLateDays)+'天':'候选到货超过本次允许逾期天数';
  if(f.code==='FINITE_CAPACITY')return '资源或排程窗口受限'+(step?'（'+step+'）':'')+'：在设备、班组、工装及日历等约束下未找到可用安排';
  if(f.code==='WIP_REMAINING')return '在制剩余工序未能完成，未形成可用供给';
  return f.code==='URGENT_REMAINING'?null:text(f.message);
 };
 const shortage=s=>s.classification==='search_unplanned'||!finite(s.quantity)||s.quantity<=0?null:'物料不足：'+(material(s.materialId)||'物料未记录')+'缺'+num(s.quantity)+(s.unit||'单位未记录');
 // Expiry rejects one candidate supply, not the demand itself: fresh supply
 // can be selected, purchased or manufactured. Keep it behind saved terminal
 // constraints, including whole-candidate evidence, without inventing a cause.
 const rejected=own.filter(f=>f.code==='URGENT_REMAINING').map(f=>f.evidence?.rejectedCandidate).filter(Boolean);
 const nested=rejected.flatMap(c=>(c.findings||[]).filter(f=>!f.need||f.need===r.id));
 const expired=f=>f.code==='MATERIAL_AT_ACTUAL_FEED'&&finite(f.evidence?.actualFeed)&&finite(f.evidence?.expiry)&&f.evidence.actualFeed>=f.evidence.expiry;
 const feedNote=f=>f.code==='MATERIAL_AT_ACTUAL_FEED'&&(expired(f)||!(finite(f.evidence?.actualFeed)&&finite(f.evidence?.ready)&&f.evidence.actualFeed<f.evidence.ready));
 const direct=unique([...own.filter(f=>!feedNote(f)).map(describe),...get('shortages').map(shortage)]);
 const saved=unique([...nested.filter(f=>!feedNote(f)).map(describe),...rejected.flatMap(c=>(c.shortages||[]).filter(s=>!s.need||s.need===r.id).map(shortage))]).filter(s=>!direct.includes(s));
 const factors=[...direct,...(saved.length?['整量候选受阻：'+saved.join('；')]:[])];
 const recovery=get('recovery');
 const expiryMaterials=unique([...own,...nested].filter(expired).map(f=>material(f.materialId)||'原候选供给物料').concat(recovery.flatMap(x=>(x.adjustments||[]).filter(a=>finite(a.actualFeedDay)&&finite(a.expiryDay)&&a.actualFeedDay>=a.expiryDay).map(a=>material(a.materialId)||'原候选供给物料'))));
 const uncertainMaterials=unique([...own,...nested].filter(f=>feedNote(f)&&!expired(f)).map(f=>material(f.materialId)||'原候选供给物料'));
 const expiryNote=expiryMaterials.length?'效期提示：'+expiryMaterials.join('、')+'的原候选供给在预计投料时到期，需重选有效批次或按采购/制造周期补料、补制；到期记录本身不代表需求无法排程。':'';
 const uncertainNote=uncertainMaterials.length?'供给提示：'+uncertainMaterials.join('、')+'的原候选供给时点或效期不满足要求，具体到期依据未完整保存；可重选有效供给或补料后试算。':'';
 const notes=[expiryNote,uncertainNote].filter(Boolean).join('');
 if(!factors.length){
  if(notes)return prefix+'原候选供给需重选或补料、补制；本运行未保存处理后的主要限制，请重新试算。'+notes;
  return prefix+'当前搜索尚未找到满足约束的完整排法；未保存具体阻断明细。';
 }
 return prefix+'主要限制：'+factors.join('；')+'。'+notes+(recovery.length?'本运行已调整供给或制造衔接并重试，有限次候选失败不能证明全局无解。':'')+(saved.length?'整量候选记录不等同于剩余量的最终阻断。':'');
}

export const deliveryColumns=[
 {key:'id',label:'需求编号',fixed:true},
 {key:'product',label:'成品编号/名称'},
 {key:'customerInfo',label:'客户编号/名称'},
 {key:'demandQuantity',label:'需求数量'},
 {key:'demandDates',label:'需求日期'},
 {key:'scheduleStatus',label:'排程状态'},
 {key:'reason',label:'说明'}
];
