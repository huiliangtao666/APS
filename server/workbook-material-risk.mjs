import {netReplenishment} from './workbook-net-replenishment.mjs';
import {materialProductionStates} from './workbook-production-states.mjs';
import {boundary,minuteMode} from './workbook-minute.mjs';
import {explainFinding} from '../src/lib/workbook-explanations.mjs';
import {materialProduction,committedMaterialNeeds} from './workbook-material-indicators.mjs';
import {materialIndicatorCard} from './workbook-material-indicator-card.mjs';
import {materialContinuity,materialContinuityCard} from './workbook-material-continuous.mjs';
import {materialDemandQuantity,materialReplenishmentQuantity} from './workbook-material-quantities.mjs';
import {materialBusinessEvents} from './workbook-material-events.mjs';
import {riskTimeline} from './workbook-risk-timeline.mjs';
import {stockQuality,purchaseBalance} from '../src/lib/material-status.mjs';
const rows=(d,t)=>d.tables?.[t]||[];
const n=v=>v===null||v===undefined||v===''||!Number.isFinite(Number(v))?null:Number(v);
const unit=u=>({kg:'千克',KG:'千克'}[u]||u||null);
const fmt=v=>v===null?'-':Number(v.toFixed(6)).toLocaleString('zh-CN',{maximumFractionDigits:3});
const sum=(items,key)=>items.reduce((s,x)=>s+(n(x[key])??0),0);
const date=(v,day)=>n(day)===null?null:new Date(Date.parse(v.identity.dayZero+'T00:00:00Z')+day*86400000).toISOString().slice(0,10);
const instant=(v,minute,precision='minute')=>n(minute)===null?'-':precision==='day'?date(v,minute/1440):new Date(Date.parse(v.identity.dayZero+'T00:00:00Z')+minute*60000).toISOString().slice(0,16).replace('T',' ');
const fail=code=>{throw Object.assign(Error(code),{code,status:422});};
export const materialRiskColumns=[{key:'material',label:'物料编号/名称'},{key:'demand',label:'需求数量'},{key:'stock',label:'期初库存'},{key:'transit',label:'待补货/在途'},{key:'production',label:'待生产/生产中'},{key:'replenishmentQty',label:'净补货'},{key:'riskAdvice',label:'风险与建议'}];

const kindOf=r=>r._kind||r.id.split(':')[0];
function rawOf(p,r){if(r._raw)return r._raw;const [kind,key]=r.id.split(':');return kind==='shortage'?(p.shortages||[]).find(s=>String(s.id)===key):({finding:p.findings,allocation:p.allocations,suggestion:p.suggestions,replenishment:p.replenishmentPlans}[kind]||[])[Number(key)];}
function materialOf(v,r){
 const raw=rawOf(v.run.result,r),d=v.input;
 return r.values.materialId||r.timeline?.materialId||[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].find(s=>s['路线工序编号']===raw?.routeStepId)?.['成品编号']||(d.mapping?.wip_remaining||[]).find(w=>w.id===r.need)?.product||rows(d,'期初在制').find(w=>w['在制批次编号']===r.need)?.['成品编号']||v.run.result.demandResults.find(x=>x.id===r.need)?.productId||null;
}
function dates(v){
 const d=v.input,start=v.run.selection.startDay??1,minute=minuteMode(d),at=start*1440;
 const edge=(field,object='GLOBAL')=>minute?boundary(d,field,start,object):0;
 const point=(day,field,object)=>{if(n(day)===null)return null;try{return Number(day)*1440+edge(field,object);}catch{return null;}};
 return {at,start,point,minute};
}
function inventory(v,id,u,clock){
 const saved=Array.isArray(v.input.tables?.['期初库存']),lots=rows(v.input,'期初库存').filter(r=>r['物料编号']===id).map(r=>{
  const quantity=n(r['当前数量']),reserved=n(r['期初已占用量']),free=quantity!==null&&reserved!==null&&quantity>=0&&reserved>=0&&reserved<=quantity?quantity-reserved:null;
  const ready=clock.minute&&n(r['快照日'])===0&&n(r['放行日'])!==null&&Number(r['放行日'])<=0?1440:clock.point(r['放行日'],'日粒度放行时点分钟','CAL'),expiry=clock.point(r['到期日'],'批次到期日内失效分钟');
  const quality=stockQuality(r),validUnit=unit(r['数量单位']??u)===u,qualified=quality.qualified,known=quantity!==null&&validUnit&&quality.known&&(!qualified||free!==null&&reserved<=quantity&&ready!==null&&expiry!==null);
  return {raw:r,quantity,reserved,free,ready,expiry,validUnit,qualified,quality,known,available:known&&qualified&&ready<=clock.at&&clock.at<expiry?free:known?0:null};
 });
 const total=saved&&lots.every(l=>l.quantity!==null&&l.validUnit)?lots.reduce((s,l)=>s+l.quantity,0):null,available=saved&&lots.every(l=>l.known)?lots.reduce((s,l)=>s+l.available,0):null;
 const amount=(predicate,known=()=>true)=>saved&&lots.every(known)&&lots.filter(predicate).every(l=>l.quantity!==null&&l.validUnit)?lots.filter(predicate).reduce((s,l)=>s+l.quantity,0):null;
 const qualityKnown=l=>l.quantity===0||l.quality.known;
 return {lots,total,available,unknown:!saved||lots.some(l=>!l.known),expired:amount(l=>l.expiry!==null&&l.expiry<=clock.at,l=>l.quantity===0||l.expiry!==null),held:amount(l=>!l.qualified||l.ready!==null&&l.ready>clock.at,qualityKnown),frozen:amount(l=>l.quality.frozen,qualityKnown),pendingInspection:amount(l=>l.quality.pending,qualityKnown),inspecting:amount(l=>l.quality.inspecting,qualityKnown)};
}
function replenishments(v,id,u,clock){
 const d=v.input;
 return rows(d,'既有采购在途').filter(r=>r['物料编号']===id).map(r=>{
  const supplier=rows(d,'供应商与供货条件').find(s=>s['供货关系编号']===r['供货关系编号']),inspection=n(supplier?.['检验天数']);
  const release=clock.point(r['预计放行日'],'日粒度放行时点分钟','CAL'),arrival=clock.point(r['约定到货日'],'日粒度到货时点分钟','CAL');
  const balance=purchaseBalance(r);
  return {...balance,arrival:n(r['约定到货日'])===null?null:Number(r['约定到货日'])*1440,id:r['在途记录编号']||[r['采购订单编号'],r['订单行号']].filter(Boolean).join('-'),quantity:unit(r['数量单位']??u)===u?balance.quantity:null,ready:release!==null&&arrival!==null&&inspection!==null?Math.max(release,arrival+inspection*1440):null,expiry:clock.point(r['预计到期日'],'批次到期日内失效分钟'),kind:'采购确认',raw:r};
 });
}

export function materialRiskSummaries(v,records,c){
 const groups=new Map(),d=v.input,p=v.run.result,clock=dates(v),mats=new Map(rows(d,'物料主数据').map(m=>[m['物料编号'],m]));
 const stockCache=new Map(),transitCache=new Map(),stockFor=(id,u)=>{if(!stockCache.has(id))stockCache.set(id,inventory(v,id,u,clock));return stockCache.get(id);},transitFor=(id,u)=>{if(!transitCache.has(id))transitCache.set(id,replenishments(v,id,u,clock));return transitCache.get(id);};
 const needLedger=committedMaterialNeeds(v,c,{inventory:stockFor,transit:transitFor});
 const add=id=>{if(id&&!c.scope.ids.has(id))return null;const key=id||null;if(!groups.has(key))groups.set(key,[]);return groups.get(key);};
 const expanded=[];
 for(const r of records){expanded.push(r);const f=rawOf(p,r);if(f?.code!=='URGENT_REMAINING')continue;
  const children=[...(f.evidence?.rejectedCandidate?.findings||[]),...(f.evidence?.rejectedCandidate?.shortages||[]).map(s=>({...s,code:'SUPPLY_SHORTAGE',message:'整量候选曾记录物料不足',evidence:{kind:'supply-shortage',timeUnit:'day',quantity:s.quantity,unit:s.unit,needTime:s.needDay}}))];
  for(const [i,child]of children.entries())if(!child.need||child.need===r.need)expanded.push({id:'candidate:'+r.id+':'+i,_kind:'finding',_raw:child,_candidate:true,need:child.need||r.need,values:{sourceKind:'整量候选因素',materialId:child.materialId??null,quantity:null,unit:null,code:child.code,message:child.message},timeline:riskTimeline(v,'finding',child)});
 }
 for(const r of records.filter(r=>kindOf(r)==='allocation'&&rawOf(p,r)?.supplyId?.startsWith('replenishment:'))){const plan=(p.replenishmentPlans||[]).find(x=>x.id===rawOf(p,r).supplyId.slice(14));if(plan&&!expanded.some(x=>kindOf(x)==='replenishment'&&rawOf(p,x)?.id===plan.id))expanded.push({id:'linked-plan:'+plan.id,_kind:'replenishment',_raw:plan,need:r.need,values:{sourceKind:'已提交补料计划（待确认）',materialId:plan.materialId,quantity:plan.quantity,unit:plan.unit},timeline:riskTimeline(v,'replenishment',plan)});}
 for(const r of expanded){const id=materialOf(v,r),g=add(id);if(g)g.push(r);}
 const restricted=['orderId','status'].some(field=>c.filters[field]&&(c.filters[field].selection.mode!=='ALL'||c.filters[field].selection.exclude.length));
 if(!restricted)for(const table of ['期初库存','既有采购在途','期初在制','制造执行记录'])for(const r of rows(d,table))add(r['物料编号']||r['成品编号']);
 for(const r of rows(d,'每日需求'))if(p.demandResults.some(x=>x.id===r['需求编号'])&&c.matches('orderId',r['需求编号']))add(r['成品编号']);
 if(!restricted)for(const r of rows(d,'物料需求来源'))add(r['所需物料编号']);
 if(!restricted)for(const draft of d.drafts||[])if(draft.status==='adopted')add(draft.materialId);
 for(const task of p.tasks||[])if(c.matches('orderId',task.orderId)&&c.matches('status',p.demandResults.find(r=>r.id===task.orderId)?.status))add(task.productId);
 for(const r of needLedger.requirements)if(c.matches('orderId',r.need))add(r.materialId);
 return [...groups].map(([id,members])=>{const r=buildSummary(v,{id,members,material:mats.get(id),clock,c,needLedger});if(c.continuous&&id){const x=r._indicators,ledger=materialContinuity(v,{id,unit:r.values.unit,stock:x.stock,transit:x.transit,production:x.production,requirements:needLedger.requirements,clock,from:c.from,to:c.to});r.continuous=ledger.public;r._continuity=ledger;}return r;});
}

// Implementation is split into inventory/record facts and card sections so no
// live stock ledger or current parameters can leak into a historical run.
function buildSummary(v,{id,members,material,clock,c,needLedger}){
 const d=v.input,p=v.run.result,u=unit(material?.['基础单位'])||unit(members.map(r=>r.timeline?.unit||r.values.unit).find(Boolean));
 const amount=x=>x===null?'-':fmt(x)+(u?' '+u:''),stock=id?inventory(v,id,u,clock):{lots:[],total:null,available:null,unknown:false,expired:0,held:0},transit=id?replenishments(v,id,u,clock):[];
 const submitted=members.filter(r=>kindOf(r)==='replenishment').map(r=>rawOf(p,r));
 const allocations=members.filter(r=>kindOf(r)==='allocation'),gaps=members.filter(r=>kindOf(r)==='shortage'&&rawOf(p,r)?.classification!=='search_unplanned'),unplanned=members.filter(r=>kindOf(r)==='shortage'&&rawOf(p,r)?.classification==='search_unplanned'),suggestions=members.filter(r=>kindOf(r)==='suggestion'),findings=members.filter(r=>kindOf(r)==='finding');
 const recordSum=list=>list.every(r=>n(r.values.quantity)!==null&&unit(r.values.unit??u)===u)?list.reduce((s,r)=>s+Number(r.values.quantity),0):null;
 const allocated=recordSum(allocations),gap=!gaps.length&&findings.some(r=>r._candidate&&rawOf(p,r)?.code==='SUPPLY_SHORTAGE')?null:recordSum(gaps),suggested=recordSum(suggestions),searchUnplanned=recordSum(unplanned),inTransit=transit.filter(t=>t.confirmed).every(t=>t.quantity!==null)?sum(transit.filter(t=>t.confirmed),'quantity'):null;
 const draft=(d.drafts||[]).filter(x=>x.status==='adopted'&&x.materialId===id),simulated=draft.every(x=>n(x.quantity)!==null)?sum(draft,'quantity'):null;
 const expiryCandidates=[...submitted.map(r=>r.expiryMinute),...stock.lots.filter(l=>l.free>0).map(l=>l.expiry),...transit.filter(t=>t.quantity>0).map(t=>t.expiry),...draft.map(t=>clock.point(t.expiryDay,'批次到期日内失效分钟')),...findings.map(r=>{const e=rawOf(p,r)?.evidence;return n(e?.expiry)===null?null:Number(e.expiry)*(e.timeUnit==='minute'?1:1440);})].filter(x=>x!==null&&x>clock.at);
 const expiry=expiryCandidates.length?Math.min(...expiryCandidates):null;
 const expiring=stock.lots.filter(l=>l.free>0&&l.validUnit&&l.expiry!==null&&l.expiry>clock.at&&l.expiry>=c.start&&l.expiry<c.end);
 const links=new Set(members.map(r=>r.need).filter(Boolean)),wips=new Set(rows(d,'期初在制').map(w=>w['在制批次编号']));
 for(const wip of [...links].filter(id=>wips.has(id)))for(const a of p.allocations||[])if(a.supplyId==='wip:'+wip&&a.need)links.add(a.need);
 const demands=[...links].filter(id=>p.demandResults.some(r=>r.id===id)),wipIds=[...links].filter(id=>wips.has(id));
 const expiringUnknown=stock.lots.some(l=>l.expiry>clock.at&&l.expiry>=c.start&&l.expiry<c.end&&(l.free===null||!l.validUnit));
 const expiringRemaining=expiringUnknown?null:expiring.reduce((total,l)=>total+Math.max(0,l.free-(p.allocations||[]).filter(a=>a.supplyId==='inventory:'+l.raw['库存批次编号']&&(a.feedMinute??a.feedDay*1440)<l.expiry).reduce((s,a)=>s+a.quantity,0)),0);
 const metrics={submitted:sum(submitted,'quantity'),expiringRemaining,stock:stock.total,available:stock.available,allocated,gap,suggested,inTransit,simulated,searchUnplanned,expired:stock.expired,held:stock.held,expiry,openingDay:clock.start};
 const reason=explainSummary(v,{id,members,findings,gaps,transit,stock,metrics,expiring,amount,submitted});
  const confirmedTransit=transit.filter(t=>t.confirmed),incomingQuantity=confirmedTransit.every(t=>t.quantity!==null)?sum(confirmedTransit,'quantity'):null,arrivalKnown=confirmedTransit.length&&confirmedTransit.every(t=>t.arrival!==null),arrivalFrom=arrivalKnown?Math.min(...confirmedTransit.map(t=>t.arrival)):null,arrivalTo=arrivalKnown?Math.max(...confirmedTransit.map(t=>t.arrival)):null;
 const production=materialProduction(v,id,u),pendingRequirements=needLedger.requirements.filter(r=>r.materialId===id&&(r.at===null||r.at>=c.start&&r.at<c.end)&&c.matches('orderId',r.need)&&c.matches('status',p.demandResults.find(x=>x.id===r.need)?.status)),pending=pendingRequirements.every(r=>r.pending!==null)?pendingRequirements.reduce((s,r)=>s+r.pending,0):null;
 const range=(from,to,finish=false)=>from===null||to===null?'-':date(v,finish&&!clock.minute?Math.ceil(from/1440):from/1440)+(date(v,finish&&!clock.minute?Math.ceil(to/1440):to/1440)!==date(v,finish&&!clock.minute?Math.ceil(from/1440):from/1440)?' — '+date(v,finish&&!clock.minute?Math.ceil(to/1440):to/1440):'');
 const demandQuantity=materialDemandQuantity(v,c,id,u,needLedger.requirements),replenishmentQuantity=materialReplenishmentQuantity(v,{id,u,members,c});
 const productionStates=materialProductionStates(v,{id,u,projection:production,stock,transit,clock,requirements:needLedger.requirements,c});
 const net=netReplenishment(v,id,u,productionStates),unconfirmedOrders=transit.filter(t=>t.unconfirmedOrder),purchaseUnconfirmed=unconfirmedOrders.every(t=>t.quantity!==null)?sum(unconfirmedOrders,'quantity'):null;
 const lifecycle=materialBusinessEvents(v,{id,u,material,stock,transit,draft,clock,production,productionStates,pendingRequirements,allRequirements:needLedger.requirements,members,rawOf,kindOf,c}),events=lifecycle.events;
 const productionIds=new Set(production.facts.map(f=>f.id)),estimates=lifecycle.production.filter(f=>productionIds.has(f.id)),estimateKnown=estimates.length&&estimates.every(f=>f.finish!==null),estimateFrom=estimateKnown?Math.min(...estimates.map(f=>f.finish)):null,estimateTo=estimateKnown?Math.max(...estimates.map(f=>f.finish)):null;
 Object.assign(metrics,{netReplenishment:net.net,recommendedReplenishment:net.suggested,purchaseUnconfirmed,demandQuantity:demandQuantity.quantity,directDemand:demandQuantity.direct,relatedDemand:demandQuantity.related,replenishmentQuantity:replenishmentQuantity.quantity,replenishmentSuggested:replenishmentQuantity.suggested,confirmedInTransit:incomingQuantity,purchaseConfirmed:incomingQuantity,purchaseInTransit:confirmedTransit.every(t=>t.inTransit!==null)?sum(confirmedTransit,'inTransit'):null,receivedPurchases:transit.every(t=>t.received!==null)?sum(transit,'received'):null,pendingInspection:stock.pendingInspection,inspecting:stock.inspecting,frozenStock:stock.frozen,arrivalFrom,arrivalTo,pending,awaitingProduction:productionStates.pending,productionUnconfirmed:productionStates.unconfirmed,productionConfirmedUnstarted:productionStates.confirmedUnstarted,inProduction:productionStates.inProgress,produced:productionStates.produced,awaitingQuality:productionStates.awaitingQuality,productionFrom:productionStates.pendingPeriod.from,productionTo:productionStates.pendingPeriod.to,productionEstimateFrom:productionStates.pendingPeriod.from,productionEstimateTo:productionStates.pendingPeriod.to});
 const unplannedProduction=lifecycle.production.filter(f=>f.source==='未排需求'),unplannedQuantity=unplannedProduction.every(f=>f.quantity!==null)?unplannedProduction.reduce((s,f)=>s+f.quantity,0):null;
 const concerns=[],measures=[];if(pending===null){concerns.push('补货计算存在缺失数据');measures.push('补齐需料日期、数量单位或供给依据');}else if(pending>0){concerns.push('待补货'+amount(pending));measures.push(submitted.length?'确认已提交补料计划，确保需料前到货放行':'安排补货并确认到货及放行日期');}
 const lateIncoming=pendingRequirements.some(r=>r.pending>0&&r.unavailable.some(l=>l.id.startsWith('transit:')&&l.reason==='晚于需料时点可用'));if(lateIncoming){concerns.push('部分已确认在途晚于需料时点可用');measures.unshift('优先协调采购提前到货和检验放行，再决定追加补货');}
 const blockedWip=pendingRequirements.some(r=>(p.findings||[]).some(f=>f.need===r.need&&f.code==='WIP_REMAINING'));
 if(unplannedQuantity>0){concerns.push('尚有未排生产需求'+amount(unplannedQuantity));measures.push('确认生产计划，协调瓶颈资源和工序衔接');}
 if(productionStates.issues.length){concerns.push('制造执行数量依据不完整或矛盾');measures.push('核对制造执行记录的批次、开工、完工和质检数量');}
 if(production.unreliable||blockedWip){concerns.push('在制续作/完工日期存在风险');measures.push('先修复续作资源或工序衔接，再重新排程');}
 if(metrics.expiringRemaining>0){concerns.push('临期预计剩余'+amount(metrics.expiringRemaining));measures.push('优先安排有效期内投料消耗');}
 if(stock.expired>0||stock.held>0){concerns.push('部分期初库存已过期或未放行');measures.push('隔离过期批次，跟进待质检、质检中及放行');}
 if(stock.unknown){concerns.push('期初库存数量、单位或可用依据不完整');measures.push('补齐库存批次的数量单位、质量及放行效期');}
 if(confirmedTransit.some(t=>t.quantity>0&&(t.ready===null||t.expiry===null||t.ready>=t.expiry))){concerns.push('已确认在途的可用条件不完整或已失效');measures.push('核实采购到货、检验放行及批次有效期');}
 const findingNames={MAX_WAIT:'工序衔接等待超限',WIP_REMAINING:'在制续作未排入',MATERIAL_AT_ACTUAL_FEED:'投料时效期或放行受限',DELIVERY_SHELF:'交货剩余保质期不足',FINITE_CAPACITY:'资源或排程窗口受限'};
 if(findings.length){concerns.push(...[...new Set(findings.map(r=>{const f=rawOf(p,r);return findingNames[f?.code]||f?.message||r.values.message||'有运行约束记录';}))]);measures.push('按具体约束调整资源、工序衔接或生产时点');}
 if(!concerns.length&&metrics.gap>0){concerns.push('历史试排有缺料记录，本范围重新净算待补货'+amount(pending));measures.push('核对续作安排，避免按旧缺口重复采购');}
 if(findings.length){concerns.push(lifecycle.issueSummary);if(lifecycle.diagnostic>0||lifecycle.issues.some(f=>f.gaps.length))measures.unshift('按缺料清单确认采购或补充生产计划，同时解决资源、工序约束');}
 const risk=concerns.length?concerns.join('；'):'本范围已确认需料未见补货缺口',recommendation=measures.length?[...new Set(measures)].join('；'):'持续跟踪到货、放行和计划执行';
 const invalidTransit=transit.some(t=>t.confirmed&&t.quantity>0&&(t.ready===null||t.expiry===null||t.ready>=t.expiry));
 const hasRisk=(gap??0)>0||(searchUnplanned??0)>0||findings.length>0||stock.unknown||stock.expired>0||stock.held>0||expiringRemaining>0||submitted.length>0||invalidTransit||pending===null||pending>0||production.unreliable||unplannedProduction.length>0;
 const qualityIssue=findings.some(r=>['MATERIAL_AT_ACTUAL_FEED','DELIVERY_SHELF'].includes(rawOf(p,r)?.code));
 return {id:'material:'+encodeURIComponent(id||'_unlinked'),materialSummary:true,values:{materialId:id,materialName:material?.['物料名称']??null,unit:u,material:[id||'未关联物料',material?.['物料名称']||(!id?'运行问题汇总':'-')].join('\n'),demand:id?amount(demandQuantity.quantity):'-',replenishmentQty:id?amount(net.net)+' / '+amount(net.suggested):'-',stock:id?amount(stock.available)+' / '+amount(stock.total):'-',transit:id?amount(purchaseUnconfirmed)+' / '+amount(incomingQuantity):'-',pending:id?amount(pending):'-',production:id?amount(productionStates.pending)+' / '+amount(productionStates.inProgress):'-',inProduction:id?[amount(productionStates.inProgress),'完工 '+range(productionStates.progressPeriod.from,productionStates.progressPeriod.to,true)+(production.unreliable?'？':'')].join('\n'):'-',produced:id?[amount(productionStates.produced),'最终完工且质检合格'].join('\n'):'-',riskAdvice:(concerns[0]||risk)+(findings.length?'；'+lifecycle.issueSummary:'')+'\n建议：'+(measures[0]||recommendation),demandGap:id?['分配 '+amount(allocated),'记录缺口 '+amount(gap)].join('\n'):'-',replenishment:id?['在途 '+amount(inTransit),'建议 '+amount(suggested),...(submitted.length?['待确认 '+amount(sum(submitted,'quantity'))]:[])].join('\n'):'-',shelf:id?[qualityIssue?'投料/交付效期风险':'最近到期 '+(expiry===null?'-':date(v,expiry/1440)),qualityIssue?'最近到期 '+(expiry===null?'-':date(v,expiry/1440)):'已到期 '+amount(stock.expired)+' / 未放行 '+amount(stock.held)].join('\n'):'-',related:'需求 '+demands.length+' 笔\n在制 '+wipIds.length+' 笔',reason,sourceKind:'物料汇总',hasRisk,hasReplenishment:submitted.length>0||transit.length>0||suggestions.length>0||draft.length>0},metrics,relatedIds:[...links],taskIds:[...new Set(members.flatMap(r=>r.taskIds||[]))],timeline:{category:'material',materialId:id,materialName:material?.['物料名称']??null,quantity:null,unit:u,events,missing:['库存为运行期初快照，未扣本运行后续分配；采购建议未采用，不抵扣已记录缺口。']},_members:members,_indicators:{net,productionStates,lifecycle,demandQuantity,replenishmentQuantity,stock,transit,production,pendingRequirements,supplies:needLedger.supplies.get(id)||[],risk,recommendation,clock}};
}

function explainSummary(v,{id,members,findings,gaps,transit,stock,metrics:m,expiring,amount,submitted}){
 const parts=[];
 if(m.gap>0)parts.push('记录缺口'+amount(m.gap));
 if(submitted.length)parts.push('补料计划已提交'+submitted.length+'笔、'+amount(m.submitted)+'，待确认；排程按预计到货放行成立');
 if(m.searchUnplanned>0)parts.push('另有未排成品'+amount(m.searchUnplanned)+'，不计作原料缺口');
 if(stock.expired>0||stock.held>0)parts.push([stock.expired>0?'已到期'+amount(stock.expired):'',stock.held>0?'未放行'+amount(stock.held):''].filter(Boolean).join('、')+'未计入期初可用');
 const firstNeed=Math.min(...gaps.map(r=>n(rawOf(v.run.result,r)?.needDay)).filter(x=>x!==null))*1440;
 const late=transit.filter(t=>t.confirmed&&t.quantity>0&&t.ready!==null&&Math.floor(t.ready/1440)>Math.floor(firstNeed/1440));
 if(late.length)parts.push('采购预计可用晚于最早缺口需料日，不能直接视为缺口已补齐');
 else if(transit.length)parts.push('在途为预计供给，须满足到货、放行和有效期条件');
 if(transit.some(t=>t.quantity>0&&t.ready!==null&&t.expiry!==null&&t.ready>=t.expiry))parts.push('在途到期不晚于预计可用时点，不能作为有效供给');
 if(m.suggested>0)parts.push('采购建议未采用，不抵扣缺口');
 if(m.simulated>0)parts.push('另有已采用模拟补货'+amount(m.simulated)+'，不等于实物到货');
 if(m.expiringRemaining===null)parts.push('临期库存数量或单位不完整，预计剩余量不作推断');
 else if(expiring.length)parts.push(m.expiringRemaining>0?'本窗口临期批次预计剩余'+amount(m.expiringRemaining)+'未安排消耗，存在到期浪费风险':'本窗口临期批次已按计划在有效期内分配消耗');
 for(const r of findings){const f=rawOf(v.run.result,r);if(!f)continue;
  const e=f.evidence||{};
  const message=f.code==='MAX_WAIT'?'存在工序衔接等待超限，属于排程约束，不计作物料缺口':f.code==='WIP_REMAINING'?'在制续作受限，未形成可用供给':f.code==='MATERIAL_AT_ACTUAL_FEED'?(n(e.actualFeed)!==null&&n(e.expiry)!==null&&e.actualFeed>=e.expiry?'候选投料时供给已到期':'候选投料时供给可用期不满足'):f.code==='DELIVERY_SHELF'?'交付时剩余保质期不足':f.code==='URGENT_REMAINING'?'需求尚未完整排入；具体候选因素见明细':f.message||f.code;
  const marked=r._candidate?'整量候选：'+message:message;if(marked&&!parts.includes(marked))parts.push(marked);
 }
 if(stock.unknown)parts.push('库存有字段缺失或单位不一致，可用量未作推断');
 if(!parts.length)parts.push(id?'本窗口未记录直接缺口；库存可用仍取决于批次质量和效期':'未保存物料关联，按运行问题说明，不推算缺料量');
 return parts.join('；')+'。';
}
export function materialRiskSummaryCard(v,{record,node,c,section='overview',offset=0,metric,daily}){
 if(node?.kind!=='risk'||node.id!==record.id||node.resource!==(record.values.materialId||record.id))fail('NODE_NOT_IN_QUERY');
 if(section!=='overview')fail('INVALID_DETAIL_SECTION');
 if(!Number.isSafeInteger(offset)||offset<0)fail('INVALID_PAGE');
 if(daily){if(!record._continuity)fail('CONTINUOUS_VIEW_REQUIRED');return materialContinuityCard(v,{record,node,focus:daily,ledger:record._continuity,offset});}
 if(metric)return materialIndicatorCard(v,{record,node,c,offset,metric});
 const id=record.values.materialId,m=record.metrics,u=record.values.unit,amount=q=>q===null?'-':fmt(q)+(u?' '+u:''),clock=dates(v),stock=id?inventory(v,id,u,clock):{lots:[]},transit=id?replenishments(v,id,u,clock):[];
 const members=record._members||[],p=v.run.result,d=v.input,keys=new Set(record.relatedIds||[]);
 const group=(key,title,fields,records,note)=>({id:key,title,columns:fields.map(([key,label])=>({key,label})),records:records.map((values,i)=>({id:String(values.id??i),values})),note});
 const groups=[];
 const submitted=members.filter(r=>kindOf(r)==='replenishment').map(r=>rawOf(p,r));
 if(submitted.length)groups.push(group('submitted','已提交补料计划（待确认）',[['id','计划编号'],['quantity','补料数量'],['gap','对应缺口'],['order','计划下单'],['ready','预计可用'],['expiry','预计到期'],['status','状态（运行时）']],submitted.map(r=>({id:r.id,quantity:amount(r.quantity),gap:amount(r.netGap),order:date(v,r.orderDay),ready:instant(v,r.availableMinute,clock.minute?'minute':'day'),expiry:instant(v,r.expiryMinute,clock.minute?'minute':'day'),status:'已提交，待确认'})),'按冻结供应商导期、检验期、最小订货量和订货倍数计算；确认记录单独保存，不表示真实到货。'));
 groups.push(group('inventory','库存批次与可用依据',[['id','批次'],['quantity','账面数量'],['reserved','期初已预留'],['available','期初可用'],['plannedUse','计划消耗'],['plannedRemaining','计划后余量'],['quality','质量状态'],['ready','放行日期'],['expiry','到期日期']],stock.lots.map(l=>{const used=(p.allocations||[]).filter(a=>a.supplyId==='inventory:'+l.raw['库存批次编号']&&(a.feedMinute??a.feedDay*1440)<l.expiry).reduce((s,a)=>s+a.quantity,0);return {id:l.raw['库存批次编号'],quantity:fmt(l.quantity)+' '+(l.raw['数量单位']||u||''),reserved:fmt(l.reserved)+' '+(l.raw['数量单位']||u||''),available:amount(l.available),plannedUse:l.validUnit?amount(used):'-',plannedRemaining:l.free===null||!l.validUnit?'-':amount(Math.max(0,l.free-used)),quality:l.raw['质量状态']||'-',ready:instant(v,l.ready,clock.minute?'minute':'day'),expiry:instant(v,l.expiry,clock.minute?'minute':'day')};}),'运行期初可用 = 账面数量 − 期初已预留，且已放行、未到期；未扣本运行后续分配。到期边界不含。'));
 groups.push(group('records','计划分配、缺口与运行因素',[['kind','性质'],['need','需求/在制'],['quantity','记录数量'],['at','日期/区间'],['reason','说明']],members.map(r=>{const raw=rawOf(p,r),finding=kindOf(r)==='finding',events=r.timeline?.events||[];return {id:r.id,kind:raw?.classification==='search_unplanned'?'未排成品（非缺料）':r.values.sourceKind,need:r.need||'-',quantity:finding?'-':fmt(n(r.values.quantity))+' '+(r.values.unit||u||''),at:events.map(e=>instant(v,e.at,e.precision)+(e.end===null?'':' 至 '+instant(v,e.end,e.precision))).join('；')||'-',reason:finding?explainFinding(raw,{...p,dayZero:v.identity.dayZero}).facts.join('；')||raw?.message||raw?.code:r.values.meaning||'-'};}),'记录缺口直接采用本运行保存的 shortages，排除 search_unplanned；不再减一次期初可用量，也不以工序等待量代替缺料量。'));
 groups.push(group('replenishments','采购在途与模拟补货',[['id','来源编号'],['kind','性质'],['quantity','数量'],['ready','预计可用'],['expiry','预计到期']], [...transit.map(t=>({id:t.id,kind:t.kind,quantity:amount(t.quantity),ready:instant(v,t.ready,clock.minute?'minute':'day'),expiry:instant(v,t.expiry,clock.minute?'minute':'day')})),...(d.drafts||[]).filter(t=>t.status==='adopted'&&t.materialId===id).map(t=>({id:t.id,kind:'已采用模拟补货（非实物）',quantity:amount(n(t.quantity)),ready:date(v,n(t.availableDay))||'-',expiry:date(v,n(t.expiryDay))||'-'}))],'采购预计可用 = max(预计放行，到货 + 检验)；未把这些预计量或采购建议从已记录缺口直接扣除。'));
 groups.push(group('suggestions','未采用的采购建议',[['id','建议编号'],['need','需求/在制'],['gap','原缺口'],['quantity','建议采购'],['order','建议下单'],['ready','建议可用']],members.filter(r=>kindOf(r)==='suggestion').map(r=>{const x=rawOf(p,r);return {id:x.id,need:x.need,gap:amount(n(x.netGap??x.quantity)),quantity:amount(n(x.quantity)),order:date(v,n(x.orderDay))||'-',ready:date(v,n(x.availableDay))||'-'};}),'建议量可能因最小订货量或采购倍数大于缺口；建议不等于已下单，不表示风险已解除。'));
 groups.push(group('demands','明确关联的需求与在制',[['id','关联对象'],['kind','对象类型'],['product','成品'],['quantity','数量'],['status','排程结果']], [...p.demandResults.filter(r=>keys.has(r.id)).map(r=>({id:r.id,kind:'需求',product:r.productId,quantity:fmt(n(r.quantity))+' '+(r.unit||''),status:r.status==='unplanned'?'未完整排入':r.lateDays>0?'迟到'+r.lateDays+'天':'已排'})),...rows(d,'期初在制').filter(w=>keys.has(w['在制批次编号'])).map(w=>({id:w['在制批次编号'],kind:'在制',product:w['成品编号'],quantity:fmt(n(w['预计合格产出']))+' '+(w['数量单位']||''),status:'按冻结在制及续作记录'}))],'只按本物料记录及 wip:供给分配关联，不按同成品或BOM猜测受影响需求。'));
 const total=groups.reduce((s,g)=>s+g.records.length,0);let index=0,count=0,bytes=0,stopped=false;
 const paged=groups.map(g=>({...g,total:g.records.length,records:g.records.filter(row=>{if(index++<offset||stopped)return false;const size=Buffer.byteLength(JSON.stringify(row));if(size>120000)fail('DETAIL_RECORD_LIMIT');if(count>=100||bytes+size>150000){stopped=true;return false;}count++;bytes+=size;return true;})}));
 return {section,node:{id:record.id,kind:'risk',resource:id||record.id},title:(id||'未关联物料')+' · '+(record.values.materialName||'运行问题'),materialSummary:true,replenishmentPlanIds:submitted.map(r=>r.id),summary:record.values.reason,fields:[{label:'运行期初',value:date(v,m.openingDay)},{label:'物料保质期',value:n(rows(d,'物料主数据').find(x=>x['物料编号']===id)?.['保质天数'])===null?'-':fmt(n(rows(d,'物料主数据').find(x=>x['物料编号']===id)?.['保质天数']))+' 天'},{label:'期初库存（可用 / 总数）',value:amount(m.available)+' / '+amount(m.stock)},{label:'计划分配 / 记录缺口',value:amount(m.allocated)+' / '+amount(m.gap)},{label:'待补货 / 在途',value:amount(m.purchaseUnconfirmed)+' / '+amount(m.confirmedInTransit)},{label:'待生产 / 生产中',value:amount(m.awaitingProduction)+' / '+amount(m.inProduction)},{label:'净补货 / 建议补货',value:amount(m.netReplenishment)+' / '+amount(m.recommendedReplenishment)},{label:'已过期 / 受限实物',value:amount(m.expired)+' / '+amount(m.held)},...(submitted.length?[{label:'已提交补料 / 待确认',value:submitted.length+' 笔 / '+amount(m.submitted)}]:[]),{label:'窗口临期预计剩余',value:amount(m.expiringRemaining)},{label:'未排成品（非直接缺料）',value:amount(m.searchUnplanned)}],groups:paged,total,nextOffset:offset+count<total?offset+count:null,taskIds:record.taskIds||[],demandTotal:p.demandResults.filter(r=>keys.has(r.id)).length,relationNote:'只读同一运行冻结数据；建议、预计供给、库存与缺口分别解释。'};
}
