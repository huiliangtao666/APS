import {materialNumber as n} from '../src/lib/material-status.mjs';
import {materialDemandQuantity} from './workbook-material-quantities.mjs';
import {PRODUCTION_EXECUTION_TABLE,productionExecutionProblems} from './workbook-production-execution.mjs';
const rows=(d,t)=>d.tables?.[t]||[],unit=u=>({kg:'千克',KG:'千克'}[u]||u||null);
const sum=(xs,key)=>xs.every(x=>n(x[key])!==null)?xs.reduce((a,x)=>a+x[key],0):null;
const difference=(a,b)=>a===null||b===null||b>a+1e-8?null:Math.max(0,a-b);
const started=t=>t.executionPrefix||['started','completed'].includes(t.executionStatus)||['已开工','已完成'].includes(t.physicalStatus);
const completed=t=>t.executionStatus==='completed'||t.physicalStatus==='已完成';
const period=xs=>xs.length&&xs.every(f=>f.finish!==null)?{from:Math.min(...xs.map(f=>f.finish)),to:Math.max(...xs.map(f=>f.finish))}:{from:null,to:null};

// Facts are read only from this run's frozen input/result. Dates and ratios do
// not create actual start, completion or quality-acceptance records.
export function productionStateFacts(v,id,u,projection){
 const d=v.input,p=v.run.result,factor=p.timeUnit==='minute'?1:1440,groups=new Map(),facts=[],sources=rows(d,PRODUCTION_EXECUTION_TABLE).filter(r=>r['物料编号']===id),wips=rows(d,'期初在制').filter(r=>r['成品编号']===id),routes=[...rows(d,'工艺路线'),...(d.mapping?.sfRoutes||[])].filter(r=>r['成品编号']===id).sort((a,b)=>Number(a['工序顺序'])-Number(b['工序顺序'])),last=routes.at(-1)?.['路线工序编号'];
 for(const t of p.tasks||[])if(t.productId===id&&t.productionId)(groups.get(t.productionId)||groups.set(t.productionId,[]).get(t.productionId)).push(t);
 const ids=new Set([...groups.keys(),...wips.map(w=>w['在制批次编号']),...sources.map(r=>r['制造批次编号'])]);
 for(const key of ids){
  const group=groups.get(key)||[],wip=wips.find(w=>w['在制批次编号']===key),matches=sources.filter(r=>r['制造批次编号']===key),record=matches[0],finals=group.filter(t=>t.routeStepId===last),legacy=projection.facts.find(f=>f.id===key),base=(d.urgentOrder?.baseGroups||d.urgentOrder?.statusPolicy?.originalGroups||[]).find(g=>g.id===key);
  const issues=record?productionExecutionProblems(record).map(x=>x.message):[];if(matches.length>1)issues.push('同一制造批次存在重复执行记录');
  if(record&&unit(record['数量单位'])!==u||wip&&unit(wip['数量单位'])!==u)issues.push('执行或在制数量单位不一致');
  const finalQuantity=finals.length&&u==='千克'?sum(finals,'quantity'):null;
  let planned=record&&n(record['计划数量'])!==null?n(record['计划数量']):wip?n(wip['预计合格产出']):n(base?.quantity)??finalQuantity;
  const byStep=new Map();for(const t of group.filter(started))byStep.set(t.routeStepId,(byStep.get(t.routeStepId)||0)+(n(t.quantity)??NaN));
  let done=record?n(record['实际完工数量']):finals.every(t=>n(t.quantity)!==null)?finals.filter(completed).reduce((s,t)=>s+t.quantity,0):null;
  let begun=record?n(record['实际已开工数量']):wip?planned:Math.max(done??0,0,...byStep.values());
  let qualified=record?n(record['质检合格数量']):null;
  if(!Number.isFinite(begun))begun=null;
  if(planned!==null&&begun!==null&&begun>planned+1e-8||done!==null&&begun!==null&&done>begun+1e-8)issues.push('开工、完工与批次计划数量不守恒');
  const confirmed=record?.['计划确认状态']==='已取消'?false:!!(group.length||wip||record?.['计划确认状态']==='已确认');
  const finish=record&&n(record['预计完工日'])!==null?Number(record['预计完工日'])*1440:legacy?.finish??(finals.length?Math.max(...finals.map(t=>t.end*factor)):null);
  const source=record?PRODUCTION_EXECUTION_TABLE:wip?'期初在制':'冻结任务及已保存执行状态',basis=record?'按批次累计执行数量；未填字段保留缺失':wip?'期初在制明确已开工，预计合格产出按原批次口径':'同批末道工序计量一次；未开工采用计划默认状态，已执行量取保存状态，不按日期推定';
  if(issues.length){planned=null;begun=null;done=null;qualified=null;}
  facts.push({id:key,need:record?.['需求编号']||group[0]?.orderId||key,source,basis,confirmed,planned,started:begun,completed:done,qualified,qualityEvidence:record?.['质检依据编号']||'-',unstarted:confirmed?difference(planned,begun):0,inProgress:difference(begun,done),awaitingQuality:difference(done,qualified),finish,failed:!!legacy?.failed,scheduled:!!legacy?.scheduled||record?.['计划确认状态']==='已确认',tasks:group.map(t=>t.id),issues,actualCompletionDay:record?n(record['实际完工日']):null});
 }
 const confirmed=facts.filter(f=>f.confirmed),active=facts.filter(f=>f.inProgress!==0),qualityRelevant=facts.filter(f=>f.completed!==0||f.qualified!==null),qualityKnown=qualityRelevant.length&&qualityRelevant.every(f=>f.qualified!==null);
 return {facts,confirmedUnstarted:sum(confirmed,'unstarted'),inProgress:sum(active,'inProgress'),produced:qualityKnown?sum(qualityRelevant,'qualified'):null,awaitingQuality:qualityRelevant.length?sum(qualityRelevant,'awaitingQuality'):null,pendingPeriod:period(confirmed.filter(f=>f.unstarted!==0)),progressPeriod:period(active),issues:facts.flatMap(f=>f.issues.map(message=>({id:f.id,message})))};
}

export function materialProductionStates(v,{id,u,projection,stock,transit,clock,requirements,c}){
 const state=productionStateFacts(v,id,u,projection),material=rows(v.input,'物料主数据').find(m=>m['物料编号']===id),manufactured=material?.['物料来源']==='制造'||projection.facts.length>0;
 const start=v.run.selection.startDay??c.from,end=v.run.selection.endDay??c.to,all=materialDemandQuantity(v,{...c,from:start,to:end,matches:()=>true},id,u,requirements),supplies=[];
 let uncertain=stock.unknown||state.facts.some(f=>f.completed>0&&(f.qualified===null||f.completed>f.qualified||stock.lots.filter(l=>l.raw['制造批次编号']===f.id&&l.validUnit).reduce((s,l)=>s+(l.quantity??0),0)<f.qualified));
 for(const l of stock.lots){if(l.qualified&&l.validUnit)supplies.push({id:'inventory:'+l.raw['库存批次编号'],quantity:l.free,ready:l.ready,expiry:l.expiry});}
 for(const t of transit.filter(t=>t.confirmed)){if(t.eligible)supplies.push({id:'transit:'+t.id,quantity:t.quantity,ready:t.ready,expiry:t.expiry});else if(t.invalid||t.quantity===null)uncertain=true;}
 const shelf=n(material?.['保质天数']);
 for(const f of state.facts.filter(f=>f.confirmed||f.inProgress>0)){
  const quantity=f.unstarted===null||f.inProgress===null?null:f.unstarted+f.inProgress;
  if(quantity===0)continue;
  supplies.push({id:'manufacture:'+f.id,quantity,ready:f.finish,expiry:f.finish===null||shelf===null?null:f.finish+shelf*1440,committed:true});
 }
 for(const s of supplies){s.used=0;if(s.quantity===null||!s.committed&&(s.ready===null||s.expiry===null))uncertain=true;}
 const netFacts=all.facts.map((r,index)=>({...r,key:r.source+'|'+r.id+'|'+index,covered:0,pending:null,coverage:[]})).sort((a,b)=>(a.day??Infinity)-(b.day??Infinity)||a.key.localeCompare(b.key));
 for(const r of netFacts){
  if(r.quantity===null||r.day===null)continue;
  const at=r.day*1440;let left=r.quantity;
  for(const s of supplies.filter(s=>s.quantity!==null&&(s.committed||s.ready!==null&&s.expiry!==null&&s.ready<=at&&at<s.expiry)).sort((a,b)=>(a.committed?0:1)-(b.committed?0:1)||(a.expiry??Infinity)-(b.expiry??Infinity)||a.id.localeCompare(b.id))){const take=Math.min(left,Math.max(0,s.quantity-s.used));if(take>0){s.used+=take;left-=take;r.covered+=take;r.coverage.push({id:s.id,quantity:take,basis:s.committed?'已有制造承诺量，日期/续作风险另列，不重复新建生产':'按需料时点有效供给'});}if(left<1e-8)break;}
  r.pending=left>1e-8&&uncertain?null:Math.max(0,left);
 }
 const selected=netFacts.filter(r=>(r.day===null||r.day>=c.from&&r.day<c.to)&&(r.kind!=='直接需求'||c.matches('orderId',r.id)));
 const unconfirmed=sum(selected,'pending'),pending=!manufactured?0:state.confirmedUnstarted===null||unconfirmed===null?null:state.confirmedUnstarted+unconfirmed;
 return {...state,unconfirmed,pending,netFacts:selected,note:'待生产=待确认净需求+已确认未开工；生产中同栏右侧显示；最终完工不重复加库存。净需求扣有效库存、采购确认及已有制造承诺量；制造延期/续作风险另列，不因迟到再次新建同量生产。按全运行分配后取本范围，其他需求占用不因筛选释放。已生产不另加库存；已完工但入库/消耗归属不足时，剩余净缺口保留缺失。'};
}
