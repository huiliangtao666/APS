import {metricNumber as num,productionSupplies} from './workbook-material-indicators.mjs';

export const continuousKinds={demand:'当前需求/需求净变化',opening:'期初预计净结余',qc:'期初待质检',expiry:'质保到期扣减',arrival:'采购预计到货',completion:'预计生产完成',shortage:'缺料数量',closing:'期末预计净结余'};
const sum=xs=>xs.every(x=>x!==null)?xs.reduce((a,b)=>a+b,0):null;
const clean=n=>Math.abs(n)<1e-8?0:Number(n.toFixed(8));

// Read-only reservation ledger: reserve the frozen remaining requirements once
// at the run opening. Physical FEFO usage still happens at the saved feed time,
// so material expiring before its intended use is not silently consumed early.
export function materialContinuity(v,{id,unit,stock,transit,production,requirements,clock,from,to}){
 const base=clock.start,at=base*1440,needs=requirements.filter(r=>r.materialId===id),events=[],lots=[],days=[],traces=new Map(),notes=[],uncertainKinds=new Set();
 const uncertain=(time,kind)=>{if(num(time)===null)for(let day=base;day<to;day++)uncertainKinds.add(day+'|'+kind);else uncertainKinds.add(Math.floor(time/1440)+'|'+kind);};
 let unknown=stock.unknown||needs.some(r=>r.unknown||r.at===null),physical=0,backlog=0,future=sum(needs.map(r=>r.unknown?null:r.quantity))??0;
 const push=(time,type,quantity,source,basis,extra={})=>{if(num(time)!==null&&quantity!==null&&quantity>0)events.push({at:Number(time),type,quantity,source,basis,...extra});};
 for(const l of stock.lots){
  if(!(l.free>0))continue;
  const source='inventory:'+l.raw['库存批次编号'];
  if(l.available>0){physical+=l.available;lots.push({source,quantity:l.available,expiry:l.expiry});}
  else if(l.qualified&&l.validUnit&&l.ready>at&&l.expiry>l.ready)push(l.ready,'release',l.free,source,'期初合格库存到达冻结放行时点',{expiry:l.expiry});
 }
 for(const r of needs){if(r.unknown||r.at===null)continue;push(Math.max(at,r.at),'feed',r.quantity,r.consumer,r.dateSource,{need:r.need});}
 const suppliers=productionSupplies(v,id,unit),byId=new Map(production.facts.map(f=>[f.id,f]));
 for(const t of transit.filter(t=>t.confirmed&&(t.quantity===null||t.quantity>0))){
  if(t.quantity===null||t.arrival===null||t.ready===null||t.expiry===null){unknown=true;notes.push(t.id+'：数量、到货、放行或效期依据缺失');}
  if(t.quantity===null||t.arrival===null)uncertain(t.arrival,'arrival');
  push(t.arrival,'arrival',t.quantity,t.id,'采购确认余额的预计到货日，尚非实际已到货',{ready:t.ready,expiry:t.expiry});
  if(t.eligible&&t.ready!==null&&t.expiry!==null&&t.ready<t.expiry)push(Math.max(at,t.ready),'release',t.quantity,'transit:'+t.id,'到货及检验/放行条件满足后计入可用',{expiry:t.expiry});
 }
 const completions=new Set();
 for(const s of suppliers){
  const key=s.id.slice(s.id.indexOf(':')+1),f=byId.get(key),finish=f?.finish??s.ready;
  if(s.quantity===null||s.ready===null||s.expiry===null){unknown=true;notes.push(key+'：生产数量、放行或效期依据缺失');}
  if(s.quantity===null||finish===null)uncertain(finish,'completion');
  push(finish,'completion',s.quantity,key,f?.finishSource||'冻结末道工序完成时点',{ready:s.ready,expiry:s.expiry});completions.add(key);
  if(s.eligible&&s.ready!==null&&s.expiry!==null&&s.ready<s.expiry)push(Math.max(at,s.ready),'release',s.quantity,s.id,'有效制造产出达到预计可用时点',{expiry:s.expiry});
 }
 for(const f of production.facts)if(!completions.has(f.id)){
  notes.push(f.id+'：未确认完工按最小周期加？另列为参考标记，不计入已确认完工量或可用余额');
  if(f.quantity===null)notes.push(f.id+'：待完成数量依据缺失，不推算为0');
 }
 for(const a of v.run.result.allocations||[])if(a.executionConsumed&&a.materialId===id){const time=num(a.feedMinute)??(num(a.feedDay)===null?at:a.feedDay*1440);push(Math.max(at,time),'consumed',num(a.quantity),a.supplyId,'历史明确已耗，不重复计入剩余需求');}
 const ordered=events.sort((a,b)=>a.at-b.at||({arrival:0,completion:0,release:1,consumed:2,feed:3}[a.type]-{arrival:0,completion:0,release:1,consumed:2,feed:3}[b.type])),allTimes=new Set([at,...ordered.map(e=>e.at),...stock.lots.map(l=>l.expiry),...transit.map(t=>t.expiry),...suppliers.map(s=>s.expiry)].filter(t=>num(t)!==null));
 const trace=(day,kind,entry)=>{const key=day+'|'+kind;if(!traces.has(key))traces.set(key,[]);traces.get(key).push(entry);};
 const take=(quantity,source)=>{let left=quantity;lots.sort((a,b)=>a.expiry-b.expiry||a.source.localeCompare(b.source));for(const l of lots){if(source&&l.source!==source)continue;const q=Math.min(left,l.quantity);l.quantity=clean(l.quantity-q);left=clean(left-q);physical=clean(physical-q);if(left<=0)break;}return left;};
 let cursor=0;
 for(let day=base;day<to;day++){
  const start=day*1440,end=start+1440,opening=unknown?null:clean(day===base?physical:physical-future-backlog),qc=sum(stock.lots.filter(l=>l.quality.pending).map(l=>l.validUnit?l.quantity:null));
  let expiry=0,arrival=0,completion=0,released=0,executed=0;
  const times=[...allTimes].filter(t=>t>=start&&t<end).sort((a,b)=>a-b);
  for(const time of times){
   for(const l of lots)if(l.quantity>0&&l.expiry<=time){expiry+=l.quantity;physical=clean(physical-l.quantity);trace(day,'expiry',{source:l.source,quantity:-l.quantity,at:time,basis:'到期仅扣尚未消耗的可用余量'});l.quantity=0;}
   while(cursor<ordered.length&&ordered[cursor].at<time)cursor++;
   while(cursor<ordered.length&&ordered[cursor].at===time){const e=ordered[cursor++];
    if(e.type==='arrival'||e.type==='completion'){if(e.type==='arrival')arrival+=e.quantity;else completion+=e.quantity;trace(day,e.type,e);}
    else if(e.type==='release'){
     if(e.expiry<=time)continue;const paid=Math.min(backlog,e.quantity);backlog=clean(backlog-paid);const remaining=clean(e.quantity-paid);released+=e.quantity;physical=clean(physical+remaining);if(remaining>0)lots.push({source:e.source,quantity:remaining,expiry:e.expiry});trace(day,'release',{...e,backlogCovered:paid});
    }else if(e.type==='feed'){
     const left=take(e.quantity);future=clean(Math.max(0,future-e.quantity));backlog=clean(backlog+left);trace(day,'feed',{...e,covered:e.quantity-left,uncovered:left});
    }else if(e.type==='consumed'){const left=take(e.quantity,e.source);executed+=e.quantity-left;trace(day,'consumed',{...e,covered:e.quantity-left});}
   }
  }
  const closing=unknown?null:clean(physical-future-backlog),demand=day===base?sum(needs.map(r=>r.unknown?null:-r.quantity)):0;
  days.push({day,opening,qc,demand,expiry:clean(-expiry),arrival:uncertainKinds.has(day+'|arrival')?null:clean(arrival),completion:uncertainKinds.has(day+'|completion')?null:clean(completion),released:clean(released),executed:clean(executed),closing,shortage:closing===null?null:Math.max(0,-closing)});
  if(day===base)for(const r of needs)trace(day,'demand',{source:r.consumer,quantity:r.unknown?null:-r.quantity,at:r.at,basis:r.dateSource,need:r.need});
 }
 if(unknown)notes.push('必要数量、单位或时点缺失，余额和缺料显示“-”，不推断为0');
 notes.push('冻结运行未保存逐日需求变更事件：首日计入剩余需料，此后变更量为0；切换窗口不会再次扣需求。','全物料需料参与结转，需求筛选不释放其他任务供给。','待检/冻结不计可用；到货、完工按来源日期展示，可用余额按实际放行条件结转；补料建议和模拟补单不计真实供给。');
 return {public:{contract:'material-continuity-v1',from,to,base,unit,days:days.filter(d=>d.day>=from),notes:[...new Set(notes)]},days,traces,needs};
}

export function materialContinuityCard(v,{record,node,focus,ledger,offset=0}){
 const {day,kind}=focus||{};if(!Number.isInteger(day)||!ledger.public.days.some(d=>d.day===day)||!Object.hasOwn(continuousKinds,kind))throw Object.assign(Error('INVALID_MATERIAL_DAY_METRIC'),{status:422});
 const d=ledger.days.find(d=>d.day===day),date=n=>new Date(Date.parse(v.identity.dayZero+'T00:00:00Z')+n*86400000).toISOString().slice(0,10),u=ledger.public.unit||'',amount=q=>q===null?'-':(q===0?0:q).toLocaleString('zh-CN',{maximumFractionDigits:6})+' '+u,value=d[kind];
 const traceKind={demand:'demand',expiry:'expiry',arrival:'arrival',completion:'completion'}[kind];
 let sources=ledger.traces.get(day+'|'+traceKind)||[];
 if(kind==='qc')sources=record._indicators.stock.lots.filter(l=>l.quality.pending).map(l=>({source:l.raw['库存批次编号'],quantity:l.validUnit?l.quantity:null,at:day*1440,basis:'期初待质检实物快照，未有质检事件不自动变更；到期不抹去实物或检验进度'}));
 if(kind==='opening')sources=day===ledger.public.base?record._indicators.stock.lots.map(l=>({source:l.raw['库存批次编号'],quantity:l.available,at:day*1440,ready:l.ready,expiry:l.expiry,basis:'原状态 '+l.raw['质量状态']+'；仅质量、放行和效期条件均满足才计可用'})):[{source:'上一日期末预计净结余',quantity:ledger.days.find(x=>x.day===day-1)?.closing??null,at:day*1440,basis:'原值结转，不再加入期初库存或重复扣需求'}];
 if(kind==='closing'||kind==='shortage')sources=[{source:'当日期初预计净结余',quantity:d.opening},{source:'需求净变化（带符号）',quantity:d.demand},{source:'当日新增可用供给',quantity:d.released},{source:'到期未用余量扣减',quantity:d.expiry},{source:'历史已耗校正',quantity:-d.executed}].map(s=>({...s,at:day*1440,basis:'按带符号分项相加得期末预计净结余；缺料=max(0,−期末)'}));
 const formulas={demand:'首日需求 = −当前剩余需料合计；后续日 = −当日需求净增加量（取消/减少时为正）',opening:'当日期初可用 = 上一期末预计净结余；首日从冻结期初合格、已放行、未过期库存起算',qc:'期初待质检 = 明确待质检的冻结快照实物量，不扣预留；不因预计日期或到期自动完成质检',expiry:'质保到期扣减 = −Σ 到期时尚未被有效消耗的可用批次余量',arrival:'在途到货 = Σ 当日约定到货的已确认在途量；到货不等于可用',completion:'在制/生产完成 = Σ 当日末道产出及原在制预计完工量；同批只计一次',shortage:'当日缺料 = max(0, −当日期末预计净结余)，为时点值，不按天累加',closing:'期末预计净结余 = 期初预计净结余 + 当日新增可用供给 + 需求净变化 − 到期未用余量 − 历史已耗校正'};
 const fields=[{label:continuousKinds[kind],value:amount(value)},{label:'期初预计净结余',value:amount(d.opening)},{label:'期末预计净结余',value:amount(d.closing)},{label:'新增可用（非到货量）',value:amount(d.released)}];
 const records=sources.map((s,i)=>({id:kind+':'+i,values:{source:s.source,quantity:amount(s.quantity),at:s.at===null?'-':date(s.at/1440),ready:s.ready===null||s.ready===undefined?'-':date(s.ready/1440),expiry:s.expiry===null||s.expiry===undefined?'-':date(s.expiry/1440),basis:s.basis,...(s.excluded?{status:'仅预计，未计可用'}:{})}}));
 return {section:'overview',metric:'overview',daily:{day,kind},node,title:record.values.materialId+' · '+date(day)+' · '+continuousKinds[kind],materialSummary:true,summary:date(day)+' 的'+continuousKinds[kind]+'为 '+amount(value)+'。'+(kind==='shortage'?'表示含未来已预留需料的净储备缺口，不等同于当日实际投料短缺，也不按天累加。':''),fields,steps:[{title:'本指标口径',formula:formulas[kind],description:'当前为冻结运行的只读推演；没有逐日需求变更事件时后续净变化为0，不能据此认定实际业务没有变更。'},{title:'串联每日余额',formula:'上一日期末 = 下一日期初；负余额表示净缺口',description:'首日需求只扣一次。后续投料时库存与已预留需求同步减少，不重复扣余额；逐批按投料时点先到期先用，到期仅扣未用余量。'},{title:'区分日期和供给资格',formula:'到货/完工数量 ≠ 当日新增可用量',description:'仅明确确认且满足检验、放行、质量及效期的供给计入可用。原预计完工但续作未排入，仅显示预计事件。'}],sourceNote:'来源：所选运行冻结期初库存、已确认采购在途、生产末道任务/在制及剩余需料；'+ledger.public.notes.join(' '),groups:[{id:'daily-'+kind,title:'本指标相关依据',columns:[{key:'source',label:'批次/需料对象'},{key:'quantity',label:'数量及单位'},{key:'at',label:'来源日期'},...(sources.some(s=>s.ready!==undefined)?[{key:'ready',label:'预计可用日'}]:[]),...(sources.some(s=>s.expiry!==undefined)?[{key:'expiry',label:'到期边界'}]:[]),{key:'basis',label:'计入依据'},...(sources.some(s=>s.excluded)?[{key:'status',label:'供给说明'}]:[])],total:records.length,records:records.slice(offset,offset+100),note:kind==='expiry'?'已投料或已覆盖前期欠料的数量不再过期扣减。':undefined}],total:records.length,nextOffset:offset+100<records.length?offset+100:null,taskIds:[],replenishmentPlanIds:[],demandTotal:0};
}
